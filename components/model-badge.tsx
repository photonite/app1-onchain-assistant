"use client";

import { useEffect, useState } from "react";
import { Cpu } from "lucide-react";
import { describeModels, type ModelsInUse } from "@/lib/models";

// Names the model(s) in use. Shown in the header; the server decides the model, so this is display only.
export function ModelBadge() {
  const [models, setModels] = useState<ModelsInUse>();
  useEffect(() => {
    fetch("/api/models")
      .then((r) => (r.ok ? r.json() : undefined))
      .then(setModels)
      .catch(() => {});
  }, []);
  if (!models?.chat) return null;
  return (
    <span
      title={`Model in use: ${describeModels(models)}`}
      className="hidden items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs text-muted md:inline-flex"
    >
      <Cpu className="size-3" aria-hidden />
      {describeModels(models)}
    </span>
  );
}
