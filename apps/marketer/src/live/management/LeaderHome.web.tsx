import React, { useState } from "react";
import { View } from "react-native";
import { Button } from "../../design/kit";
import { ProfileCard } from "../storefront/ProfileCard";
import { readAccountCard } from "../storefront/accountCard";
import { useOverview } from "../overview";
import { SalesMetrics, useSalesWorkspace } from "./Entry";
import type { LeaderProps } from "./LeaderHome";

// A manager with no personal team retains her own shop. She never impersonates a supervisor.
export function SalesLeaderHome(props: LeaderProps) {
  const [turn,refresh] = useState(0);
  const overview = useOverview(turn);
  const {entry,view} = useSalesWorkspace({...props,enabled:true,preference:{mode:"last"},
    onChange:()=>{refresh(n=>n+1);props.onChange();}});
  if (!entry) return null;
  const open=()=>void entry.open("statement");
  return <View style={{gap:8,paddingHorizontal:14,paddingTop:8}}>
    {view}
    <ProfileCard profile={props.profile} overview={overview} options={readAccountCard({points:false})}
      hidden={props.hidden} locked={props.locked} expected={0} wallet={open} points={open}
      toggleHidden={props.hide && (()=>props.hide?.(!props.hidden))}
      salesMetrics={<SalesMetrics entry={entry} masked={props.hidden||props.locked} loading={overview.loading}
        balance={overview.wallet?.balance} pickups={()=>void entry.open("pickups")}/>}/>
    <Button title="إدارة فرقي" onPress={()=>void entry.open("teams")}/>
  </View>;
}
