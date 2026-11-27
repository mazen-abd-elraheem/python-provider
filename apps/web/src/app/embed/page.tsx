import { Suspense } from "react";
import { EmbedIde } from "@/components/ide/EmbedIde";
import { IdeWorkbenchSkeleton } from "@/components/ui/Skeleton";

export default function EmbedPage() {
  return (
    <Suspense fallback={<IdeWorkbenchSkeleton />}>
      <EmbedIde />
    </Suspense>
  );
}

