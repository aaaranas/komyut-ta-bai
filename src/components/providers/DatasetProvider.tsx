"use client";

import { Fragment, useEffect, useState } from "react";
import { useConditions } from "@/components/providers/ConditionsProvider";
import { datasetVersion, installDataset } from "@/core/transit/catalog";
import { api } from "@/lib/api";

/**
 * Keeps the phone on the same dataset snapshot as the server. The app ships
 * with the bundled dataset; when the researcher activates an upload, it is
 * fetched once and everything that reads the catalog is remounted.
 */
export function DatasetProvider({ children }: { children: React.ReactNode }) {
  const { snapshot } = useConditions();
  const [version, setVersion] = useState(datasetVersion);
  const wanted = snapshot?.dataset_version;

  useEffect(() => {
    if (!wanted || wanted === datasetVersion()) return;
    let cancelled = false;
    void api
      .dataset(datasetVersion())
      .then(({ dataset }) => {
        if (!dataset || cancelled) return;
        installDataset(dataset);
        setVersion(dataset.version);
      })
      .catch(() => {}); // Retried when the next snapshot arrives.
    return () => {
      cancelled = true;
    };
  }, [wanted, snapshot?.generated_at]);

  return <Fragment key={version}>{children}</Fragment>;
}
