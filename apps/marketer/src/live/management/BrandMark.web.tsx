import React from "react";
import { ChartNoAxesCombined, ClipboardList, Eye, House, Settings2, UserRound, UsersRound, Wallet } from "lucide-react-native";
import { useJasmine } from "../../design/Theme";
import { JasmineIcon } from "../../design/JasmineIcon";

const lineIcons = {
 team:UsersRound, account:UserRound, order:ClipboardList, clipboard:ClipboardList,
 wallet:Wallet, chart:ChartNoAxesCombined, eye:Eye, home:House, gear:Settings2,
};
export type SalesMark = keyof typeof lineIcons;

export function BrandMark({name,size}:{ name:SalesMark;size:number }) {
 const jasmine=useJasmine();
 const Line=lineIcons[name];
 if(jasmine)return <JasmineIcon name={name} size={size}/>;
 return <Line size={name==="eye"?17:name==="home"?19:Math.round(size*.72)}
              strokeWidth={1.65} color="currentColor" aria-hidden/>;
}
