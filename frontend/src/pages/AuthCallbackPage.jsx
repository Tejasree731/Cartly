import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { Spinner } from "../components/ui";

export default function AuthCallbackPage() {
  const [searchParams] = useSearchParams();
  const { completeOAuthLogin } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const token = searchParams.get("token");
    if (!token) {
      navigate("/login?error=Missing+authentication+token", { replace: true });
      return;
    }

    completeOAuthLogin(token).then((user) => {
      if (user) {
        navigate("/", { replace: true });
      } else {
        navigate("/login?error=Could+not+verify+Google+login", { replace: true });
      }
    });
  }, [searchParams, completeOAuthLogin, navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F6F7F9]">
      <Spinner label="Completing sign-in..." />
    </div>
  );
}

