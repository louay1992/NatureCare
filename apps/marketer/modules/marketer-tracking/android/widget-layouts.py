# Writes the widget's three layouts (src/main/res/layout/nc_tracking_{compact,widget,tall}.xml) from one template, so the
# header, stepper and footer stay identical across sizes. Edit here, then run: python3 widget-layouts.py src/main/res/layout
import sys
out=sys.argv[1]
B='android:fontFamily="@font/nc_arabic_bold" android:includeFontPadding="false"'
R='android:fontFamily="@font/nc_arabic_regular" android:includeFontPadding="false"'
def pb(id_,size,drawable):
    return (f'<ProgressBar android:id="@+id/{id_}" style="@android:style/Widget.ProgressBar" android:layout_width="{size}dp" android:layout_height="{size}dp" '
            f'android:layout_gravity="center" android:minWidth="{size}dp" android:maxWidth="{size}dp" android:minHeight="{size}dp" android:maxHeight="{size}dp" '
            f'android:indeterminate="true" android:indeterminateOnly="true" android:indeterminateDrawable="@drawable/{drawable}" android:indeterminateTint="#FFFFFFFF" '
            f'android:mirrorForRtl="false" android:importantForAccessibility="no" android:visibility="gone"/>')
def header(emblem,icon,title_sp,title_lines):
    return f'''      <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:orientation="horizontal" android:gravity="center_vertical">
        <FrameLayout android:layout_width="{emblem}dp" android:layout_height="{emblem}dp">
          <ImageView android:id="@+id/nc_emblem" android:layout_width="match_parent" android:layout_height="match_parent" android:src="@drawable/nc_emblem_preview" android:importantForAccessibility="no" android:contentDescription=""/>
          <ImageView android:id="@+id/nc_icon" android:layout_width="{icon}dp" android:layout_height="{icon}dp" android:layout_gravity="center" android:src="@drawable/nc_state_in_delivery" android:importantForAccessibility="no" android:contentDescription=""/>
          {pb("nc_courier",emblem-10,"nc_avd_courier")}
          {pb("nc_check",icon+2,"nc_avd_check")}
        </FrameLayout>
        <LinearLayout android:layout_width="0dp" android:layout_weight="1" android:layout_height="wrap_content" android:orientation="vertical" android:paddingStart="12dp">
          <TextView android:id="@+id/nc_heading" android:layout_width="match_parent" android:layout_height="wrap_content" android:text="طلب رقم 26" android:textAlignment="viewStart" android:textColor="#D9E6BD" android:textSize="12sp" {R} android:maxLines="1" android:ellipsize="end"/>
          <TextView android:id="@+id/nc_state" android:layout_width="match_parent" android:layout_height="wrap_content" android:text="طلبك في طريقه" android:textAlignment="viewStart" android:textColor="#FFFFFF" android:textSize="{title_sp}sp" {B} android:maxLines="{title_lines}" android:ellipsize="end"/>
        </LinearLayout>
        <TextView android:id="@+id/nc_count" android:layout_width="wrap_content" android:layout_height="wrap_content" android:layout_marginStart="8dp" android:background="@drawable/nc_pill" android:paddingStart="10dp" android:paddingEnd="10dp" android:paddingTop="3dp" android:paddingBottom="3dp" android:textColor="#FFFFFF" android:textSize="11sp" {B} android:maxLines="1" android:visibility="gone"/>
      </LinearLayout>
'''
def stepper(frame,node,top):
    cols=[]
    names=["تم التسجيل","مع الكابتن","قيد التوصيل","تم التسليم",""]
    for i in range(5):
        # Defaults for the widget picker's preview (it shows this XML as it is): four stages, the fifth hidden.
        gone=' android:visibility="gone"' if i==4 else ''
        tin=' android:visibility="invisible"' if i==0 else ''
        tout=' android:visibility="invisible"' if i==3 else ''
        cols.append(f'''        <LinearLayout android:id="@+id/nc_stop{i}" android:layout_width="0dp" android:layout_weight="1" android:layout_height="wrap_content" android:orientation="vertical" android:gravity="center_horizontal"{gone}>
          <FrameLayout android:layout_width="match_parent" android:layout_height="{frame}dp">
            <LinearLayout android:layout_width="match_parent" android:layout_height="match_parent" android:orientation="horizontal" android:gravity="center_vertical">
              <ImageView android:id="@+id/nc_track_in{i}" android:layout_width="0dp" android:layout_weight="1" android:layout_height="3dp"{tin} android:scaleType="fitXY" android:src="@drawable/nc_track" android:importantForAccessibility="no" android:contentDescription=""/>
              <FrameLayout android:layout_width="{node+8}dp" android:layout_height="3dp"/>
              <ImageView android:id="@+id/nc_track_out{i}" android:layout_width="0dp" android:layout_weight="1" android:layout_height="3dp"{tout} android:scaleType="fitXY" android:src="@drawable/nc_track" android:importantForAccessibility="no" android:contentDescription=""/>
            </LinearLayout>
            {pb(f"nc_pulse{i}",frame,"nc_avd_pulse")}
            <ImageView android:id="@+id/nc_node{i}" android:layout_width="{node}dp" android:layout_height="{node}dp" android:layout_gravity="center" android:src="@drawable/nc_node_preview" android:importantForAccessibility="no" android:contentDescription=""/>
          </FrameLayout>
          <TextView android:id="@+id/nc_stop_label{i}" android:layout_width="match_parent" android:layout_height="wrap_content" android:text="{names[i]}" android:gravity="center" android:textColor="#FFFFFF" android:textSize="11sp" {R} android:maxLines="1" android:ellipsize="end"/>
        </LinearLayout>''')
    return f'      <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:orientation="horizontal" android:layout_marginTop="{top}dp">\n'+"\n".join(cols)+'\n      </LinearLayout>\n'
def segments():
    segs=[]
    for i in range(5):
        m='' if i==0 else ' android:layout_marginStart="4dp"'
        segs.append(f'        <ImageView android:id="@+id/nc_seg{i}" android:layout_width="0dp" android:layout_weight="1" android:layout_height="4dp"{m} android:scaleType="fitXY" android:src="@drawable/nc_segment" android:importantForAccessibility="no" android:contentDescription=""/>')
    return '      <LinearLayout android:layout_width="match_parent" android:layout_height="4dp" android:orientation="horizontal" android:layout_marginTop="10dp">\n'+"\n".join(segs)+'\n      </LinearLayout>\n'
FOOTER=f'''      <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:layout_marginTop="8dp" android:orientation="horizontal" android:gravity="center_vertical">
        <TextView android:id="@+id/nc_time" android:layout_width="0dp" android:layout_weight="1" android:layout_height="wrap_content" android:textAlignment="viewStart" android:textColor="#D9E6BD" android:textSize="12sp" {R} android:maxLines="1" android:ellipsize="end"/>
        <TextView android:id="@+id/nc_open" android:layout_width="wrap_content" android:layout_height="wrap_content" android:layout_marginStart="8dp" android:background="@drawable/nc_pill" android:paddingStart="12dp" android:paddingEnd="9dp" android:paddingTop="4dp" android:paddingBottom="4dp" android:drawableEnd="@drawable/nc_chevron" android:drawablePadding="2dp" android:gravity="center_vertical" android:text="فتح التفاصيل" android:textColor="#FFFFFF" android:textSize="12sp" {B} android:maxLines="1"/>
      </LinearLayout>
'''
FOOTER_MEDIUM=f'''      <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:orientation="horizontal" android:gravity="center_vertical">
        <TextView android:id="@+id/nc_details" android:layout_width="0dp" android:layout_weight="1" android:layout_height="wrap_content" android:text="الطلب مع الكابتن في رحلة التوصيل" android:textAlignment="viewStart" android:textColor="#D9E6BD" android:textSize="13sp" {R} android:maxLines="1" android:ellipsize="end"/>
        <TextView android:id="@+id/nc_open" android:layout_width="wrap_content" android:layout_height="wrap_content" android:layout_marginStart="8dp" android:background="@drawable/nc_pill" android:paddingStart="12dp" android:paddingEnd="9dp" android:paddingTop="4dp" android:paddingBottom="4dp" android:drawableEnd="@drawable/nc_chevron" android:drawablePadding="2dp" android:gravity="center_vertical" android:text="فتح التفاصيل" android:textColor="#FFFFFF" android:textSize="12sp" {B} android:maxLines="1"/>
      </LinearLayout>
'''
SPACER='      <FrameLayout android:layout_width="match_parent" android:layout_height="0dp" android:layout_weight="1"/>\n'
def details(lines,sp,top):
    return f'      <TextView android:id="@+id/nc_details" android:layout_width="match_parent" android:layout_height="wrap_content" android:layout_marginTop="{top}dp" android:text="الطلب مع الكابتن في رحلة التوصيل" android:textAlignment="viewStart" android:textColor="#D9E6BD" android:textSize="{sp}sp" {R} android:maxLines="{lines}" android:ellipsize="end"/>\n'
def page(comment,body,top=14,bottom=12):
    return f'''<?xml version="1.0" encoding="utf-8"?>
<!-- {comment}
     Generated by widget-layouts.py (run it after editing) with the other two sizes so the header, stepper and footer stay identical; TrackingWidget
     fills in the state, the colours and the bitmaps. The backdrop is drawn at the cell's own size, so the card fills the
     launcher cell. @android:id/background lets Android 12+ grow the app's window out of the widget when it is tapped. -->
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android" android:id="@+id/nc_widget" android:layout_width="match_parent" android:layout_height="match_parent" android:layoutDirection="rtl">
  <FrameLayout android:id="@android:id/background" android:layout_width="match_parent" android:layout_height="match_parent">
  <FrameLayout android:id="@+id/nc_card" android:layout_width="match_parent" android:layout_height="match_parent">
    <ImageView android:id="@+id/nc_backdrop" android:layout_width="match_parent" android:layout_height="match_parent" android:scaleType="fitXY" android:src="@drawable/nc_tracking_background" android:importantForAccessibility="no" android:contentDescription=""/>
    <LinearLayout android:layout_width="match_parent" android:layout_height="match_parent" android:orientation="vertical" android:paddingStart="16dp" android:paddingEnd="16dp" android:paddingTop="{top}dp" android:paddingBottom="{bottom}dp">
{body}    </LinearLayout>
  </FrameLayout>
  </FrameLayout>
</FrameLayout>
'''
open(f"{out}/nc_tracking_compact.xml","w").write(page("Compact (under 176 dp): the state, the order, a segmented progress line and one line of detail.",
    header(44,24,16,1)+segments()+details(1,12,7),10,8))
open(f"{out}/nc_tracking_widget.xml","w").write(page("Medium (176 dp and up, the default 4x2): the state with the order and update time, the connected stepper, and a footer of one line of detail beside the details button.",
    header(46,26,17,1)+stepper(30,24,6)+SPACER+FOOTER_MEDIUM,12,10))
tall_details=f'''      <LinearLayout android:id="@+id/nc_details_panel" android:layout_width="match_parent" android:layout_height="wrap_content" android:layout_marginTop="8dp" android:background="@drawable/nc_panel" android:paddingStart="12dp" android:paddingEnd="12dp" android:paddingTop="6dp" android:paddingBottom="6dp" android:orientation="vertical">
  {details(2,13,0)}      </LinearLayout>
'''
open(f"{out}/nc_tracking_tall.xml","w").write(page("Large (260 dp and up): a bigger emblem, a two-line state, the stepper, the detail or the captain's note in a panel, the update time and the details button.",
    header(52,28,18,2)+stepper(34,26,6)+tall_details+SPACER+FOOTER.replace('android:layout_marginTop="8dp" android:orientation','android:layout_marginTop="4dp" android:orientation'),12,10))
