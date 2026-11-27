import { Suspense } from "react";
import { IdeWorkbench } from "@/components/ide/IdeWorkbench";
import { IdeWorkbenchSkeleton } from "@/components/ui/Skeleton";

export default function HomePage() {
  return (
    <Suspense fallback={<IdeWorkbenchSkeleton />}>
      <IdeWorkbench />
    </Suspense>
  );
}

