import { useNavigate } from "@tanstack/react-router";

export function useOpenUsage(): () => void {
  const navigate = useNavigate();
  return () => void navigate({ to: "/usage" });
}
