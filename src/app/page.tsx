import { Suspense } from "react";
import { StudioRecorder } from "@/components/StudioRecorder";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-canvas text-xs text-ink-muted">
          Loading Teanbris Studio…
        </div>
      }
    >
      <StudioRecorder />
    </Suspense>
  );
}
