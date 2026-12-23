import { useEffect, useState } from "react";
import { previewTechnologyRecord } from "../../api/technology";

export default function useTechnologyPreview(payload) {
  const key = payload && JSON.stringify(payload);
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await previewTechnologyRecord(JSON.parse(key), controller.signal);
        if (!controller.signal.aborted) setResult({ key, attempt, data });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ key, attempt, error });
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, attempt]);
  if (!key) return {};
  if (result?.key !== key || result.attempt !== attempt) return { loading: true };
  return { ...result, retry: () => setAttempt(n => n + 1) };
}
