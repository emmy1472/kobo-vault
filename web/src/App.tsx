import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router";
import Layout from "./components/Layout";
import { api, session, User } from "./lib/api";
import { useSession } from "./lib/hooks";
import Activity from "./pages/Activity";
import AddMoney from "./pages/AddMoney";
import Crypto from "./pages/Crypto";
import Home from "./pages/Home";
import Kyc from "./pages/Kyc";
import Login from "./pages/Login";
import Ops from "./pages/Ops";
import Receipt from "./pages/Receipt";
import Register from "./pages/Register";
import Send from "./pages/Send";
import Settings from "./pages/Settings";
import Withdraw from "./pages/Withdraw";

export default function App() {
  const s = useSession();
  const user = s?.user;

  // Keep the cached profile fresh (tier, PIN status) after each sign-in.
  useEffect(() => {
    if (user) api<User>("me/").then(session.setUser).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  if (!user) {
    return (
      <Routes>
        <Route path="/register" element={<Register />} />
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }
  return (
    <Layout user={user}>
      <Routes>
        <Route path="/" element={<Home user={user} />} />
        <Route path="/send" element={<Send user={user} />} />
        <Route path="/add-money" element={<AddMoney user={user} />} />
        <Route path="/withdraw" element={<Withdraw user={user} />} />
        <Route path="/crypto" element={<Crypto user={user} />} />
        <Route path="/activity" element={<Activity />} />
        <Route path="/tx/:id" element={<Receipt />} />
        <Route path="/kyc" element={<Kyc />} />
        <Route path="/settings" element={<Settings user={user} />} />
        {user.is_staff && <Route path="/ops" element={<Ops />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
