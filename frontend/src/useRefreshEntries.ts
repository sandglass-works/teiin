import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigation } from "react-router";
import { classify, type Failure } from "./failure.ts";

/** 更新失敗時も表示中の名簿と入力を保つ。遷移・送信が始まったら、その前の読み取りを破棄する。 */
export function useRefreshEntries<T>(
  initial: T,
  id: string,
  read: (id: string, signal: AbortSignal, current: T) => Promise<T>,
) {
  const navigation = useNavigation();
  const pending = useRef<AbortController | null>(null);
  const [update, setUpdate] = useState<{ source: T; value: T }>();
  const [activity, setActivity] = useState<{ source: T; signal: AbortSignal; state: "loading" | Failure }>();
  const state: "idle" | "loading" | Failure =
    activity && activity.source === initial && !activity.signal.aborted ? activity.state : "idle";
  const value = update && update.source === initial ? update.value : initial;
  const refresh = useCallback(
    async (load = read) => {
      if (navigation.state !== "idle" || pending.current) return;
      const controller = new AbortController();
      pending.current = controller;
      const request = { source: initial, signal: controller.signal };
      setActivity({ ...request, state: "loading" });
      try {
        const next = await load(id, controller.signal, value);
        if (!controller.signal.aborted) {
          setUpdate({ source: initial, value: next });
          setActivity(undefined);
        }
      } catch (error) {
        if (!controller.signal.aborted) setActivity({ ...request, state: classify(error) });
      } finally {
        if (pending.current === controller) pending.current = null;
      }
    },
    [id, initial, navigation.state, read, value],
  );

  useEffect(() => {
    const resume = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", resume);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      pending.current?.abort();
      pending.current = null;
    };
  }, [refresh]);

  return {
    value,
    refresh,
    state,
    disabled: navigation.state !== "idle" || state === "loading",
  };
}
