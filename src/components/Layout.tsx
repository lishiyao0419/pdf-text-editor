import { Outlet } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";

export const Layout = () => {
  return (
    <>
      <Outlet />
      <Toaster position="bottom-center" offset={20} mobileOffset={86} />
    </>
  );
};
