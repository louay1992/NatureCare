import { useRef, useState } from "react";
import { Modal, Pressable, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { orderBy, parseIdList } from "../domain/lens";
import type { AreaGroup } from "../domain/operations34";
import { ArrangePanel } from "./OrderLens";
import { Button, Icon, Sheet, Text, useTheme } from "./primitives";

interface AreaOrderProps {
  groups: AreaGroup<unknown>[];
  saved: string;
  onSave: (order:string) => Promise<void>;
  onClose: () => void;
}

/** A permutation of just the visible areas. Other filters' areas retain their
 * slots. Order IDs, lens settings, collapsed rows and status chips are untouched. */
function mergeAreas(saved:string, ids:string[]) {
  const visible = new Set(ids);
  let index = 0;
  const merged = parseIdList(saved).map(id => visible.has(id) ? ids[index++] : id);
  const next = merged.concat(ids.slice(index)).join(",");
  return parseIdList(next).join(",") === next ? next : null;
}

export function AreaOrderSheet({groups,saved,onClose,onSave}:AreaOrderProps) {
  const {s,colors} = useTheme();
  const insets = useSafeAreaInsets();
  const closeRef = useRef<(()=>void)|null>(null);
  const pending = useRef(false);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const [history,setHistory] = useState<string[][]>([]);
  const initial = orderBy(groups,g=>g.key,parseIdList(saved));
  // New groups join the current list in saved order. Removed groups and old
  // counts never linger in the draft or in an undo step.
  const list = orderBy(initial,g=>g.key,history.at(-1) || []);
  const changed = list.some((g,i)=>g.key!==initial[i].key);
  const items = list.map(g=>({
    id:g.key,
    title:g.showProvince && g.province ? g.area+" · "+g.province : g.area,
    subtitle:"الطلبات "+g.orders.length+"\u2002 القطع "+g.pieces,
  }));
  function edit(next:string[][]) {
    if(saving)return;
    setError("");
    setHistory(next);
  }
  async function save(){
    if(!changed || pending.current)return;
    const order = mergeAreas(saved,list.map(g=>g.key));
    if (order === null) {
      setError("تعذّر حفظ كل المناطق. راجع القائمة وحاول مجدداً.");
      return;
    }
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      await onSave(order);
      closeRef.current?.();
    } catch {
      pending.current = false;
      setSaving(false);
      setError("تعذّر حفظ الترتيب على الجهاز. حاول مجدداً.");
    }
  }
  const cancel = () => {if(!pending.current)closeRef.current?.();};
  function tool(id:string,title:string,icon:string,enabled:boolean,action:()=>void) {
    const disabled = !enabled || saving;
    return (
      <Pressable testID={"area-order-"+id} accessibilityRole="button" accessibilityLabel={title}
        disabled={disabled} accessibilityState={{disabled}} onPress={action}
        style={({pressed})=>[s.row,{minHeight:48,gap:6,paddingHorizontal:5,opacity:disabled ? 0.34 : pressed ? 0.68 : 1}]}>
        <Icon name={icon} size={16}/>
        <Text style={{fontWeight:"700",fontSize:14,color:colors.primary}}>{title}</Text>
      </Pressable>
    );
  }
  return (
    <Modal visible transparent onRequestClose={cancel}>
      <GestureHandlerRootView style={{flex:1}}>
        <Sheet edge outlineClose title="ترتيب المناطق" testID="area-order-sheet" closeRef={closeRef} holdClose={()=>pending.current}
          onClose={onClose} footer={<View style={{gap:6,marginVertical:-2,marginHorizontal:-1,paddingBottom:Math.max(0,insets.bottom-12)}}>
            {!!error && <Text accessibilityRole="alert" style={{color:colors.red}}>{error}</Text>}
            <View style={[s.row,{gap:6}]}>
              <Button field testID="area-order-save" icon="check" disabled={!changed || saving}
                label={saving?"جارٍ الحفظ…":"حفظ الترتيب"} onPress={()=>void save()} style={{flex:1}}/>
              <Button field testID="area-order-cancel" label="إلغاء" style={{minWidth:57}} outline disabled={saving} onPress={cancel}/>
            </View>
          </View>}>
          <Text style={[s.muted,{fontSize:14,lineHeight:24,marginTop:-2}]}>
            {items.length>1 ? "اسحب من المقبض أو استخدم السهمين. يبقى ترتيب الطلبات داخل كل منطقة كما هو." : "يحتاج الترتيب إلى منطقتين على الأقل."}
          </Text>
          {!!items.length && <View pointerEvents={saving?"none":"auto"} style={{marginHorizontal:1}}>
            <ArrangePanel mode="areas" items={items} onChange={ids=>edit([...history,ids])}/>
          </View>}
          <View style={[s.row,{justifyContent:"space-between",flexWrap:"wrap",marginBottom:-6}]}>
            {tool("undo","تراجع","undo",history.length>0,()=>edit(history.slice(0,-1)))}
            {tool("reset","الترتيب الأصلي","refresh",changed,()=>edit([...history,initial.map(g=>g.key)]))}
          </View>
        </Sheet>
      </GestureHandlerRootView>
    </Modal>
  );
}
