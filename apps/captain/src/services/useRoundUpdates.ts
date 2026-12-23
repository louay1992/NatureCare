import { useState } from "react";
import type { ReplyList } from "@naturecare/ui/src/orderConfirmation";
import type { Snapshot } from "../domain/types";
import { mergeUpdates, roundUpdates, type RoundUpdate } from "../domain/round-updates";

// Update on snapshot identity changes only. Never invalidate the order list or make another request.
export function useRoundUpdates(data:Snapshot|null|undefined,replies:ReplyList|undefined){
  const [last,remember]=useState<{data:typeof data; replies?:ReplyList; entries:RoundUpdate[]}>({data,replies,entries:[]});
  const visible=data?.owner===last.data?.owner?last.entries:[];
  if(data!==last.data||replies!==last.replies){
    const delta=data&&last.data?roundUpdates({...last.data,replies:last.replies},{...data,replies},data.savedAt):[];
    remember({data,replies,entries:delta.length?mergeUpdates(visible,delta):visible});
  }
  return visible;
}
