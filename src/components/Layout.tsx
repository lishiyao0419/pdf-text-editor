import { Outlet } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";

export const Layout = () => {
  return (
    <>
      <Outlet />
      <Toaster
        position="bottom-center"
        offset={{ top: 20, right: 20, bottom: 20, left: 20 }}
        mobileOffset={{ top: 86, right: 16, bottom: 20, left: 16 }}
      />
    </>
  );
};
