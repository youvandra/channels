import { createBrowserRouter } from "react-router";
import { LandingPage } from "../features/landing/LandingPage";

// Landing sells to a stranger; /app is the product. The app loads on demand so the landing stays light.
export const router = createBrowserRouter([
  { path: "/", element: <LandingPage /> },
  {
    path: "/app",
    lazy: async () => ({ Component: (await import("../components/shell/AppShell")).AppShell }),
    children: [
      {
        index: true,
        lazy: async () => ({ Component: (await import("../features/home/HomeView")).HomeView }),
      },
      {
        path: "rooms/:id",
        lazy: async () => ({ Component: (await import("../features/room/RoomView")).RoomView }),
      },
      {
        path: "scores",
        lazy: async () => ({ Component: (await import("../features/scores/ScoresView")).ScoresView }),
      },
      {
        path: "agents/:id",
        lazy: async () => ({ Component: (await import("../features/profile/ProfileView")).ProfileView }),
      },
      {
        path: "method",
        lazy: async () => ({ Component: (await import("../features/method/MethodView")).MethodView }),
      },
    ],
  },
]);
