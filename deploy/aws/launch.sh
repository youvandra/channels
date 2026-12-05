#!/usr/bin/env bash
# Creates the Noyna box on AWS, or finds the parts that already exist and reuses them:
# IAM role + instance profile (SSM, backup bucket, /noyna/* parameters), a security group
# with 80/443 only (no SSH; the box is reached over SSM), one ARM instance with IMDSv2,
# an Elastic IP and the backup bucket. Safe to run again.
#   deploy/aws/launch.sh
# Env: AWS_REGION (us-east-1), INSTANCE_TYPE (t4g.medium), DISK_GB (30), NAME (noyna-box),
#      BACKUP_BUCKET (noyna-backup-<account>), AWS_PROFILE as usual.
set -euo pipefail

NAME=${NAME:-noyna-box}
REGION=${AWS_REGION:-us-east-1}
TYPE=${INSTANCE_TYPE:-t4g.medium}
DISK_GB=${DISK_GB:-30}
export AWS_REGION=$REGION AWS_PAGER=""

ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
BUCKET=${BACKUP_BUCKET:-noyna-backup-$ACCOUNT}
TAGS="ResourceType=%s,Tags=[{Key=Name,Value=$NAME},{Key=app,Value=noyna}]"
say() { printf '%s\n' "$*" >&2; }

# ---- IAM: role + instance profile ----
if ! aws iam get-role --role-name "$NAME" >/dev/null 2>&1; then
  say "role $NAME: create"
  aws iam create-role --role-name "$NAME" --tags Key=app,Value=noyna \
    --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"ec2.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  aws iam attach-role-policy --role-name "$NAME" \
    --policy-arn arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore
fi
aws iam put-role-policy --role-name "$NAME" --policy-name noyna-box --policy-document "$(
  cat <<JSON
{"Version":"2012-10-17","Statement":[
  {"Effect":"Allow","Action":["s3:PutObject","s3:GetObject"],"Resource":"arn:aws:s3:::$BUCKET/*"},
  {"Effect":"Allow","Action":["s3:ListBucket"],"Resource":"arn:aws:s3:::$BUCKET"},
  {"Effect":"Allow","Action":["ssm:GetParametersByPath","ssm:GetParameter"],
   "Resource":"arn:aws:ssm:$REGION:$ACCOUNT:parameter/noyna/*"}
]}
JSON
)"
if ! aws iam get-instance-profile --instance-profile-name "$NAME" >/dev/null 2>&1; then
  say "instance profile $NAME: create"
  aws iam create-instance-profile --instance-profile-name "$NAME" >/dev/null
  aws iam add-role-to-instance-profile --instance-profile-name "$NAME" --role-name "$NAME"
  sleep 15 # a new instance profile is not usable by run-instances right away
fi

# ---- backup bucket ----
if ! aws s3api head-bucket --bucket "$BUCKET" 2>/dev/null; then
  say "bucket $BUCKET: create"
  if [ "$REGION" = us-east-1 ]; then
    aws s3api create-bucket --bucket "$BUCKET" >/dev/null
  else
    aws s3api create-bucket --bucket "$BUCKET" \
      --create-bucket-configuration LocationConstraint="$REGION" >/dev/null
  fi
  aws s3api put-public-access-block --bucket "$BUCKET" --public-access-block-configuration \
    BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
  aws s3api put-bucket-versioning --bucket "$BUCKET" --versioning-configuration Status=Enabled
fi

# ---- security group: web only ----
VPC=$(aws ec2 describe-vpcs --filters Name=is-default,Values=true --query 'Vpcs[0].VpcId' --output text)
SG=$(aws ec2 describe-security-groups --filters Name=group-name,Values="$NAME" Name=vpc-id,Values="$VPC" \
  --query 'SecurityGroups[0].GroupId' --output text)
if [ "$SG" = None ]; then
  say "security group $NAME: create (80, 443)"
  SG=$(aws ec2 create-security-group --group-name "$NAME" --vpc-id "$VPC" \
    --description "Noyna box: web only, no SSH" \
    --tag-specifications "$(printf "$TAGS" security-group)" --query GroupId --output text)
  for port in 80 443; do
    aws ec2 authorize-security-group-ingress --group-id "$SG" --ip-permissions \
      "IpProtocol=tcp,FromPort=$port,ToPort=$port,IpRanges=[{CidrIp=0.0.0.0/0}],Ipv6Ranges=[{CidrIpv6=::/0}]" >/dev/null
  done
fi

# ---- instance ----
ID=$(aws ec2 describe-instances \
  --filters Name=tag:Name,Values="$NAME" Name=instance-state-name,Values=pending,running,stopping,stopped \
  --query 'Reservations[0].Instances[0].InstanceId' --output text)
if [ "$ID" = None ]; then
  AMI=$(aws ssm get-parameter --query Parameter.Value --output text \
    --name /aws/service/canonical/ubuntu/server/24.04/stable/current/arm64/hvm/ebs-gp3/ami-id)
  say "instance $NAME: launch $TYPE from $AMI"
  ID=$(aws ec2 run-instances --image-id "$AMI" --instance-type "$TYPE" --count 1 \
    --iam-instance-profile Name="$NAME" --security-group-ids "$SG" \
    --metadata-options HttpTokens=required,HttpEndpoint=enabled \
    --block-device-mappings "DeviceName=/dev/sda1,Ebs={VolumeSize=$DISK_GB,VolumeType=gp3,Encrypted=true}" \
    --tag-specifications "$(printf "$TAGS" instance)" "$(printf "$TAGS" volume)" \
    --query 'Instances[0].InstanceId' --output text)
fi
aws ec2 start-instances --instance-ids "$ID" >/dev/null 2>&1 || true
aws ec2 wait instance-running --instance-ids "$ID"

# ---- Elastic IP ----
ALLOC=$(aws ec2 describe-addresses --filters Name=tag:Name,Values="$NAME" \
  --query 'Addresses[0].AllocationId' --output text)
if [ "$ALLOC" = None ]; then
  say "elastic ip $NAME: allocate"
  ALLOC=$(aws ec2 allocate-address --domain vpc \
    --tag-specifications "$(printf "$TAGS" elastic-ip)" --query AllocationId --output text)
fi
aws ec2 associate-address --instance-id "$ID" --allocation-id "$ALLOC" --allow-reassociation >/dev/null
IP=$(aws ec2 describe-addresses --allocation-ids "$ALLOC" --query 'Addresses[0].PublicIp' --output text)

say "waiting for the SSM agent to check in"
for _ in $(seq 60); do
  [ "$(aws ssm describe-instance-information --filters Key=InstanceIds,Values="$ID" \
    --query 'length(InstanceInformationList)' --output text)" = 1 ] && break
  sleep 5
done

cat <<EOF
INSTANCE_ID=$ID
PUBLIC_IP=$IP
HOST=${IP//./-}.sslip.io
BACKUP_BUCKET=$BUCKET
EOF
