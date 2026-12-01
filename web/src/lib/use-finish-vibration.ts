import { useEffect } from "preact/hooks";
import { vibrateOnSuccess } from "./motion";

export function useFinishVibration(finishedHere: boolean): void {
  useEffect(() => {
    if (finishedHere) vibrateOnSuccess();
  }, [finishedHere]);
}
