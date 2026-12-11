"use client";
import { ErrorScreen } from "@/components/shell/ErrorScreen";

export default function ErrorPage({ error, retry, reset }: { error: unknown; retry?: () => void; reset?: () => void }) {
  return <ErrorScreen error={error} retry={retry ?? reset} />;
}
