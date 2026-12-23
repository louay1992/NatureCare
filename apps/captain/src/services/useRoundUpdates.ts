import { useState } from "react";
import type { ReplyList } from "@naturecare/ui/src/orderConfirmation";
import type { Snapshot } from "../domain/types";
import { mergeUpdates, roundUpdates, sameRound, type RoundUpdate } from "../domain/round-updates";

// Update on snapshot identity changes only. Never invalidate the order list or make another request.
export function useRoundUpdates(data:Snapshot|null|undefined,replies:ReplyList|undefined){
  const [last,remember]=useState<{data:typeof data; replies?:ReplyList; entries:RoundUpdate[]}>({data,replies,entries:[]});
  const visible=sameRound(last.data,data)?last.entries:[];
  if(data!==last.data||replies!==last.replies){
    const delta=data&&last.data?roundUpdates({...last.data,replies:last.replies},{...data,replies},data.savedAt):[];
    let entries=delta.length?mergeUpdates(visible,delta):visible;
    // A burst can exceed the 12 visible changes. Drop revoked targets even
    // when the corresponding removal notice falls outside that window.
    if(data && last.data?.orders!==data.orders && entries.length){
      const owned=new Set(data.orders.filter(o=>o.captain_id===data.captain.id).map(o=>o.id));
      entries=entries.filter(e=>!e.order||owned.has(e.order));
    }
    remember({data,replies,entries});
  }
  return visible;
}
