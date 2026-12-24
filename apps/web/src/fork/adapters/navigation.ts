import { useNavigate } from "@tanstack/react-router";

export function useOpenUsage(): () => void {
  const navigate = useNavigate();
  return () => void navigate({ to: "/usage" });
}

/** Settings, Sharing & access: how others reach this Mac. */
export function useOpenSharing(): () => void {
  const navigate = useNavigate();
  return () => void navigate({ to: "/settings/access" });
}
