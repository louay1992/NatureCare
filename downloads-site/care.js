(() => {
'use strict'
const {esc:E,icon:I,logo:L}=window.NC
const WA='https://web.nature-care.net/',LOGIN=WA+'?download=account'
const AI_ENABLED=false // compiled off in the static preview. Requires the server-only, same-origin adapter.
const AI_IMAGES=false // separate permission for redacted JPEG classification
const TICKETS_ENABLED=false // authenticated same-origin service only
const visualTemplates={"ads":"9/f39/f39/fw3Nnp+Pj39/f39/f29eTb2+b19fXx8O/v8O3KvLu8u8Dn8erb1M/k2V1FVFhIRb/18O/v7u/txrS1tbO55/f39/f39vX19fXu6ujw9/f19vb27Ozz9PTz9vf39vL09PK2r+Pl49/19/bv6+326NXc5vTr6+/29fHv7/Lv7O3u8u/v8PXx6N7f39zd4Nre2tvh7vHp5+bn5eLktJCQj6nq8uzs7Ozq0t5uXVxZa97z7u7u7u3s68mrqqzA7fb4+Pj4+Pj4+Pf3+Pf2+P7+/v7+/fHg2+bk4vT48/Hx8fDw7+bt7uzv9/Xq6Ofn3tPZ0OLp4eP09Orm3N3b2tva5OTO0vP16+jo6Ojl3+Dk6efq9fj7+vr6+vX09fj6+vr4+f7++Pf32d7f8Ov6/Pj5/v74+fn4+ez38vv9+Pj9/fz9/f37+fv8/f34+P3+/v7++uPg9Pv9/fj5/vv29PLt6ufx4Pf7+Pn+/fz8+/bv8vn5/f34+f39/f39/f379vb2+fj5+/n5+fn46eDc29rs9w==","assist":"7uHg7Pf39ubm5tTp+Pjx5ePu9/f36efo1+r59/f7+vv8+/z8+/v7+fj39/bq/fz9/fz8/f3w6/b3+fP07e/w7+7w8e/z9/f8+/z8/Pz8/Pz8+/n39/br/fz8/Pz9/fzh5/f3+vT78/T18/X38vT29/f7+/z8/Pz8/Pz8+Pj39/bq/fr6/Pr6+/bk6/f3+vf38PDx8u/w7/H29/f29fTz9fP28/Xx9PX29/r6+vr6+O7s7u7r8PX1+Pj4+Pj39fP09PT09PDw9vb29ujJ0N3V3cvf9fb4+Pj49Ors7urw7PD3/f39/v7+/v7++d7k9fbn3+f+//3z9PTy5+z09/v7+/774ePe5OHe4vT29vT09O/q6Ofn5+nu9vbx7u7u5uTh4eDj4uv29/v7+/jx8e7v8fL08/b28/Hx8O7s6+ru7+/x9vXv7Ozr2tPZ2Ors7O719fb29vX09PT09fb29vX29vb29vXw8PX29vb29s6fmpqiucG/uJyamp/Odj0rLEc/n549SS4tQ3eORT4/R0BmakFFQ0FIjw==","basket":"IyQeHiEfHR0cHRoaHh4lJyEiJCQjIiEhHh4jISs5SUpJSUlJSUhISEYuLzhXWFhYWFhYVVVVUzozOjs8PDw8PDw6Ojo5Mm57e3t7e3p6e3p6enpt6fn5+fn59fX4+Pj39+j89v7+/v7+/dnb4srU5P38/f39/f398+Xv7+3x+/f39unh7eXl6Onr3vb69/bxyM7Wy9HM2amL6/v49/fv7e7t7e3uy8r2/Pn4+Pn7+/v7+/v7+/367N3b5vX04Of4+/T3/Pnl2cvI59igteL14Of8+enh1tzw5sPO7/nt8vz68evn7/j9/Pz9/Pj6/frr3t/o/f799PHt9vb7+/Hq6/L9/v76+vr7/Pz79e7r/f7+/PL28/P2+/z7+Pb+/v78+fr6+vr7/f7+/v7+++zl5+Xk7Pf9+/z8/Pz8+/v7+vv7/Pbs9vjt7f7+/v796tzn9u34+u7v/v7+/vTr6vT7+fX07/r9/f369vjz+Ovc3tvQ8/n5+d3M1dPly25oaGxzc3J0bGhnbsq7UUxMUVtcXl1QTExRuw==","browse":"Rkc1NT05MTEwMSYmNzZPUz8/SUlDRD9AMTFEQGGQxcbFwsLCwsC/wLprb4rz9fT09fT07evs6JR3kZWWlpaWlpaWlpaUeujm5ufo5ujo6err7e/u5tnW1drd6e/w8vP17PfVj5ytrMrs69XS4dnc89iqpJunw+Xo3d7j4OX13LyhkZex4Nq/vsDCz/PgvbeenaHgllRaW1pv4uPZ2tbX1ujfxMfIytT18+no6ert9vf4+PDu8/P9/f39/f39/f365+Pi7fn26Pb39/Ly9aJkbmWm+PPP8Pbx3tzsdjtXPHr36ePu9vDj5O93P0lAevjy8vT49vHz9bSIi4m19Pf29Pf14vX18PHj3uzc9OfU8tmi8cWe7Jt/0+H05s701OLz0cDxxqfj6O7g3Ozp5/Ho5+3v6fPx6uvu9fXz7+zm6urs7+LI5fD18/Ds69ze19zt273w6+bO1+jz6ePV2e/r4PPv0abg6fTu5NLr8sydmZmcr72+vLqnlp3Ndj0qLEc+n51ShWsuQ3eORT4/R0Fna0ZaUUJIjw==","catalog":"7uHg7Pf3797h2+Tp+Pjx5OLt9/ft4N/f4uv4+Pf29vX08vPz8/Pz8/Lz9/P27/Lw8PDx7u/y8/L29/b39fLt7Ozt8Ofm7u/u9fLx8trc197q1tnm+Pf29/f28vHx8fPs6/L39/f39/b16uvu6e3r8Pb29vT08/X29vTz8/P19+7049vR7vjqztXFxPH38/DV1evy9NLE0Id97/bw35Wd3PPrbWtrVHDu9uquc3jf9O1lS0U+eO/25Ipph+Pz8H9UTUuY8vfx4sTT7fb14tPR0+b1+O3m397i7/zw4t3d5PH35c7T0NDi/NPSztDP7vn57ejp6/X88+3r6u71+fvh5efn8vzz4ebk6vT5/fDq4Nrp/Pnx59ng8fj9/Pn49/b6/fz59/f19Pn76enm5+/99efk5vD19vf19PT19vj39fX19eXL8uPX2vD47uTZ2tPy3L3o38XX7/btxcnp7PTt3+fUzevv7+bHu97w9c2clpOeuMC/urSflZ3Ndj0qLEY/n55ShGouQ3eORT4/R0BnakZZUUJIjw==","finance":"7d709/f39/Xf2Nzp9/fy6PX29/f39ubo6e/39vbs4OL6/v7++ujh5+z09vPu8Pj5+fn27+7u9PX3/Pv8+/v66+rq5vDk8/f77/Hx8O3n4+bq8Njy9PDu7+rGv8DG6u/u8fTx5tXf0mZiYmfT4tvp8N2wra2qoJucnqanp6vbnj46PDw0PEA7QDw+QJmVODM4OC8rKyotOTk3j5Y7Ojk4MSswNztAQEOPlj87OzAtLzY0WVRbWZKTODM1Ly5DSkdNSk1KkZEzMjAxMTEuLS0tLS2MkjQyM0RKTDAtOkJLS5CbQ0FESUdEPTxCQ0JBmOjY1NDP2NfT0tTS09Tn9NrU0tHq6NbW19HZ2fT18O7s4+Tl5eLh4uHn9ffz8vLx8fLKpqamprzx9erX3NfR42xTT09MXdz19PHy8vHz1b28vLzK8Pb19fX19fX08+vt6e3x9vn5+fn5+fj49vb19fT2+Pj4+Pbay+jt3+7s9a6JgXx/fJOSe4F7e3+rWVk8LkIrb3ArRS4sRFN1TUFARD5MTT1EQD9GdA==","finish":"VlJRVVlZWVNUVE5UWVlfYGBjZmZmYWBhW2JmYsrk5OTk5ODf5OPj4+PJ/Pn+/v7+/v777OLi5uv9+f7+/v7+/vPR1uDW6v///v7+/fr79/z9/v7+/////v706enp/f///v7///7+9tzU0+v6///+/v/////z5Nva5vT+/v7///////369PT5/P/+/v//////9ujZ0t/u/////v/////44uLj4/b+/v7//f39/fz49/f4+/38/f336eHk5ebm5uLk5Obl9fXl4uLm4+Lg4eHk2dzw9ezl4N/d49/h5ePW1/D37uvn5+jn5ufn5+jo9f79/fz8/fz9/f3y7e32+PTy+/7+/v7+/vnr7vX38vP8/v7+/v788+/v9/n19/3//v7+/vvy8/T59/Lx+////v7+9ezu7Pb17u76//7///797+jq9f38/f3+/f39/v35+Pf7//7//////////u/r5/X68vX+//7+/v79+urt8vXm6vj4+Pjv7Onq5OTvy25paWlydW9waGhobsu7UUxMTFddVVVNTExRuw==","gift":"7d709/f39/fn1eLp9/fy6PX29/f39+7l6vD39vXq3+H5/f397+nk5uzz8+ni5O3u8vfv7+3t8/XNZFxmYlx64Orm4+nr8s9vaHVyaIPe6ODd5unw26agoaKlpKWmpKOjqN2rPjo6QlhPUFBDOjo+qujBvLy9vb29u7Wztbvl9fT08/P08/Pv1s/Y0+jw8/Pz8/Pz8/Lx8fLx7/D8/Pz8/Pz88vDw8vLt8+/v7+/v7+/v7u7o3ur07PTx6fPv6fXr65lmtvb29vb29vX29fX03Lzi9vTn7/Lr6/Xo8INzcb329fL09fP09PPzqYyP0vXx6+P6/Pz8/Pv38/L09O/t7/7///79/fv29Pbz8PX7/Pz8+u/x8fLx9PX09fX19fX08/Ly8vP18/X39/f39fbt1dzZ4un39/f39/bl6+Lk6Onl6vf39/f39/b29fX19fX29/f39/f39vb29/b29vf29fX19fPY2PL09PT09qx/fI+NfpOTfIJ9fICrUj0qVGMyb3ArRS4sRFNzQj1LUkFMTTxEQD9GdA==","invite":"7d709/f39/Xf2Nzp9/fy6PX29/f39ubo6e/39vbs4OL6/v797+rk5+z09vPu8Pj5+fnw8O7u9PX3/Pv8+/v66+rq5vDk8/X37O7u7+zl4uPm7dXv2qqnp6ain5+en5+foteeR0RJRjQtLDE8PT45lZc7Njk6MC0xMzk8NjWPlj08OzozMUdIS0pSR5GcSERFOjc1NTdAPj4+k97KyMnIx8fHx8fEv77Z9unn7fz8/Pz8++Dd4PH04Nnb4uLi4uLgvcDK7t5dQEBHUFVSSkU/P13e5ohvb3Z/fn95c29vh+b06uPi4uLp6eTi4uHp9PXt29nb4u7u3dva2+319fX19PX19fX19PX09fX3+/38/Pz56Ojo7O/p9fb7/O7w7+/q6ujs5tn09fj49fb29ff19fb29fX3/P39/fz06Ozt6vLu9fb6///69Ofh3ebm6df09ff4+Pbz8/Pz9PT08/T19PT09PLY2PL09PT09a6IgY6FfJOTfIJ9fICsWVk8REgsb3ArRS4sRVN1TUFART5MTT1EQD9GdA==","newgoal":"VlJRVVlZWVNUVE5UWVlfYGBjZmZmYWBhW2JmYsrk5OTk5N/e4+Pj4+LK/Pn+/v7++t3n5+zv4+/9+f7+/v721dDh2ODf7f37+/v7+/r6+vr68e729fb29vb29PT08vTz8/P0+/r6+vnx8fHv8PHw8vv39/f38+3q8Ovt7+31/v7+/v77+vn6+fXv6/X69fX19fX19fX08ezs9u3p6enp6Ojo5NHN2dLo7erq6urg3ODc2t7d0ej38fHw8PDv7+7u7u7w9v3///7+/f396djU2/r8/f7++vPy9PLy7/Dy+/z9/Pz8+/v7+/v7+vr7/P3+/v35+fj48+Pn5Pr8/f7+/PT08PPx8PP0/Pz9/f38/Pz8/Pz18/L7/f3///////r69+De4/n8/f7+/v799PX18vD3/P3+/v7+/v39/vrs8O/u9fb29vb29vb29fP08vP09P39/f39/f39/f39/fT15OLi4eDh3+De3+Dj9L9eWVlbZGVpZllYWV6/v2BbW11tb25tXFpbYL/16OTa2tfa2tjX2OTo9Q==","orders":"7uHg7Pf39/f39/Xi3Ofx5eLt9vb29vb28d7c6fb09vT19/f39fT08/Ly9vD28fX6+/r18vLw8fD29vX29vTz6+vs35eAzfP28PLx8fTj5urViFy29vb29/f39vX19fHf3O729vb29vb29vb27+ro8Pby8PD1/Pz8/Pvw9fP19ePf5Ov5/v///t/j3vL28PL28fP+////9/Ly9vbw8fH5+fn5+fn59PD39ejp6ubb2eXq6t/a3/T26ezt6eDb5uzs3dbY9Pb3+Pj4+Pj4+Pj39/f29uvl5ev7/f79/d7r4fL16Ony6/H+///++e/r9Pbx8vj5+f7/////9u/29/Px8/Pz8vP09PPx8vb15erq59rT4urp2tHU8/bx8PDu6ent8O/n5ur19vf39/f39/f39/f39/b19Pf39/f39/f39/f39+bR9ff39/f39/f39/f33L/y9/f39/f39/f39/fu5Pb39/fx8ff39/f3982emqq0vcG/uJyamp/Odj0raotRn549SS4tRHeORT9MWUVmakFFQ0FIjw==","plus":"7uHg7Pf39ubm5tTp+Pjx5OLt9/f26ebo1ur49/f39PL09vb29vb19vb29vbs4eT09fX29fX29fbjx8PCwcHBwcHBwcHE4p9SUlQ2NTU1NTxHQU2hkTs+Py8yMjIwOUNBRJKaNDIyP1dcWkxFW1dTnOCxra2usLCvr6ytrbDg9/Xy9fj67+nz7Nfa1fH39/j6/Pv38/fu4uXj8vf28vX27+zr7/Ty6/T29/LN5vTqubbp9N2l7/f37NDo8+nNzenz4tLt9vbk3uHz6tHX6vPd3+L29/Hr8PXt5+jt9O7s8Pb29vX19vX09fT09fX19vX06+307u307Ors8+z09vf4+Pj39/f39/j49/X3+/3+/vbz8u7w+OLw9vfw8f7+/fzjtsPwxef19/r6+/v7+vfw8PbQ3vT3+/r6+/r08/Hw8d3c8/j+/v7+/vr49fT29Pb2+P7+/v/+/v306/Hu8fX3+vv8/Pz39/v7+/v7986empuiusLAuJ2amp/Odj0rLEc/n549SS0tRHeORT4/R0BmakFFQ0FIjw==","price":"TFBVRztJS0hHTDZBRUGNj5GLho2OjIyLhImKh/Hp7uf7/O/l3eDr3ufu9fLz8fj58e/v7u3v8fj39OXn5+X49e3m5ej2+fPq7e7z8vTz7+vr8vX57eLt7/z56eTl5uju8vfRpKSkxvj6+vr8+vr6/IxNVk9z4tva8vvg2Ov6m1BaX4P18dny+/bm4Prz5ePb6PP09fP19fr8/fj5+PPw8PTz8vT0+Pj37vXx8NvR8OTw083ijdXj8dbl0M7fn+GjkMpvwujq5Ojb2evj5unl8+Dw6uzl6+bl8/Lz8/L18vTx5/Ly6Oj19vby6NTV2PX09/bv8fb29vPw6ujt9/z96tvh3N/Z5/n29vf5/v7x6Obr597d97+59vfy8fnv6fTz7vP1ptv289nX7+LK7ujb5/LY9Pf4+Pb79/Lv7+zz9PHy9/j6+vr6+fP08/T19PX29/v14+vm7eLo6fn39/f5/fjr7e7q5+To99/y+Pn7+vr18u7t7O3rxuL1+PLy32heZWlqbWhfX6b37/DbYFVcYmJmYlhXoA==","protect":"7uHg7Pf39/f15dzn+Pjx5ePu9/f39/Th4ez49/b39/f4+Pj49/f39/f2+f7+/v79/fLi3OPj7fP4/Pz8/Pz89vP19PX19vf7+/v7+/r49fb5+Pj2+f79/P389NDY1N7n4vf59u7t7err6Ozs7vTy+Pn97Ozs6evp6unt/P/5+PLr7Orp6+ns6+38/vn49PL7/f389/H19ff7+Pbd3fb+/vbp5eTn6+v29/n5+/z8+/n49/n6+/f39/f39/f39/f39/f39vf39vf39vb29vb29/f29/f29/f39vb29vb29vb39/b39vb29/b39vf39/f39vf39/b29vf39/b39/f29vb29vf29/b29vf39/b39vb39/b39vf29/f39vb39/f39/f39vb39/f29/f39/f39/f39vf39/b39/f39/f39/f39/f39vb29vf29vb29vb29/f29/f39/f39vf29vf39/b29/fy8ff39vf3986empqhusG/uJyamp7Odj0rLEc/n549SC0tRHeNRT4/R0BmakFFQ0FIjw==","review":"JicoJCElJSUkJSAjJCNCR0hGREZGRkZGREVFQMvk5OTk5N7e4+Pj4+PK/Pn+/v7339vs69/j5fX9+f/+/uHX19zY4dTW6//+//7//erZ5OHb2dfm///+///96+7z8fDz7/f//v7+/v7z7/Pz6+vo9P/+//7///n27fF6ZWnC/v7+/v7++vTv86eZnNX8/f39/f39+/v6+vj6+/v///////zv8O3v6/P5+/////////7++e3o7Pj7//////////bv6+7y+vv//////////vbu6O/5+////////vXv6O7t8Pr7/Pz8/Pz8+vn5+fn6+/z7+/v7+/v7+vb49/j7+////v7+/v756Orn6/j7///+/v7+/v768u7y+fv///7//v7+8ejh5uv5+////v/+/v79+PPw9Pr7///+//7+9O3i6+nv+fz8/f39/fz29vb29fb7+/r5+fr6+vn6+vr5+vvQfXh4enyEgIJ6eHh90LlKRUVHTFxVV0dFRUq47dLPz8/IxcfHz8/P0u317Ozs6+Hc3eDq6+vr9Q==","social":"WVlZWVlZWVlWUE9UWVlZWVlZWVlZWVRRUVRZWVhZWVlZWFdXV1lZWVhYWVhWVFhSTE9SWVZWVllYWlpZWVZWVlZZWVlZWFlZWVhYWFhVTk9PTk1TWFhXVFNTU1FRUU9RUVRNOTc3Nzg4ODc2NjY4TUEkIyMmLS0tKSQjIyNBU0dFRUVFRUVGRUVFR1NXVVVLSExKSkxMTlVVV1dWVVRTU1NTU1RVVVVXVlVVTUpNS0tLTVBVVVZaWlpZV1hXV1dYWVpaWqPDxMTExMDAxMTExMOj+fr9/f328uvz8vbr8PH89P7+/uC+u9K5xrzB2fr19PLz8+2+rq6urbPo9erjydHn11c9V1dCQL779fTz9PTxybi5uLW76/v29vb29vb19fX06+n09Pz8/Pz8/Pz8/Pz7+/T19vb29vb29vb29vb29Pz5+fn5+fn5+fn58e/39fX19fT19vf39/f19PTx6uzp6ezu+vz8/Pz89Pjz8vLy8vLy8/Pz8/P4zG9paW50dXRzbWlpb8u7UkxMVmBeXlpRTExSuw==","spf":"7uHg7Pbs4Nvl5Nrq+Pjx5OLt9uTY3eLc3ev49/Xy8fDw7u3q6+3w8O709PPz6+vq59/d6fPy6/T07u/u6OPf0b3j7e3t9PTu7u3r5dfAwebt7e309O7u7evcwsfl6+3t7fT07u7t6uLKzuvs7e3t9PTu7u3iv5XB6uzt7e309O3u7eGccbPn7O3t7fT17+7u7ezr7e3u7u7u9fb19fX19vX29vX19fT19ej17/f39/b29fDj4en39/f39vb19ebk6+Hf7vf39/fy3+Hi8O3n5+Lt9/f39/DV29jZ1dPbzN/29vb29vb29vX29vX19fbv4d/q9vzx9v379fj49eng2tzv7+jr8/nv8/j15tvKz+zw6O3y9uPr+Pbt5t/r9v78/P389Pf49+7m5u39//759vP6+ff3693g6/7//fP18vf29/j29fr7/f39/Pn39vj3+Pj2/v7+/v79+fX29/f39fT09PT07efr6+fu9Mx3cHJucoDk9+3t6uzzuGVpbGhtZN78+u3R0eTy3tvZztDY7vDw+Pf2+Q==","switch":"VlBXWVlZWVhST1BUWFlXVFhYWFhYWFNUVFZYWFhVUVFaW1tbVlRSU1VXWFdWVllaWllXVlZWV1hZWllaWlpZVFRVU1ZSV1hYVVVWVlVSUlJTVU5WUEFAQEA/PT09Pj4+Pk8+IyIkIx4cHB0hISEfOjwgHiAgHhwdHiAhHh45PCEgICAeHiMkJSQnJDo9JCIjHx8fHh8iISIgOlFLSkpKSkpKSkpJR0dQWFRUVlpbW1tbWlJRUlZYUlBQUlJTU1JSRkhLVlErIiIkJigmJSMiIitRXkpDQ0VHR0dGRENDSl7U6urq6urk5Orq6erq1P35///////+7+Xg7eLu/fr+/v7+/v7W1uDV4/Lw5urq6urq6eji3t3e7ebT6uji4+Lg49LO1M3m7+bp6ODh4OHh4d7h4O36+fr6+vr6+vr58u/y9/jy/////////vDe39n1+/r8/Pz8/Pz7+Pf39fr8/Pz27+vu7u3s8O/u+Pnz/vHv7e7u7+La39v1+vf+/v7++Pb26t7g4/b8/Pz8/Pz59/j49/f2+w==","targets":"7uHf6/b39uXl5tTp+Pjn1tTf6uzt4NrbzeDu77VkY2NuhImFeHOJgoK369PR0tDNzMzM0dPT1Or49vH19eTQz9r58O/r9/b29vf37+rp7fj29vX38u3q6/H7+Pj8/Pn0+/fu2tDT4vjw7/j88O30+PDi4eHq+Ozs+/3v7PX49PHw8PP59fX4+PX09/b39/f39/f27eXl8PL09Pf39/f39/bs3uHu5+3z9PT08/Pz8/Lx8fHw8fPs7ePe2cvCuLS0tbXd6+zhyrWTd1g0JiYoKZfp6sSalnFVQy4lQ6ScmunppUxORjcuJyYyVFGX6OmdNTExLCclNEJDSpXo6aQ1NDMyMTExNUtNo+ns8N7W0dDR1tjIxtbv7O75/PDhysTj6tDU2vnu8PPm08nQxubn2N3X+fDy+vn19fXk9fnw8/T68vT6/fv4+PT39/X19fb09fz/+vLy8fDx8fHw8vX2+fz89vHs7PLz8vHw9s6empqiucG/uJyamp/Odj0rLEc/n549SS0tRHeNRT4/R0BmakFFQ0FIjw==","team":"7d709/f39/f379vq9/fy6PX29/f39/ft5vD39vXr4OL6/f387+nk5+zz9vHs7vXx7u7o7e3s8vXy6N3j1nFpanLX5t/q8fPu5Onjp6SkqOLp5e3y9/b19vb29fX16evl6u/37uTj+/rj5Pv44eTn9vf75PX9/eTl/Pzm2fr39/rt8f347uv1+/Do8fb08vLy8fLz8vHx8fHx9PLs4drd5+3s3tjY2OHw8+7t7e3t7u3r7Ozr7PLw6+rq59ra2Nbl6urq7/Hr6urq6Onp5+rr6+vxxmtjY2NlaXt/gYGGhs2iQT89PkBES1JaYGNirqA/PD07PUFMXXh5i4avnz47PTs7PkJHTVFUVKafPTo5Ozg7RFJeY2VbpJ08PT44Njc6ntLQ062pnj8/PjUzNDaUvby9nqegPDU3NjU0ND1NTUM9ndaNg4SDgoKCg4eHgojU9vb19fX19fX07u/u8PT3+Pj49/Xa2vPv7+/v9ayAfI6FfpKTfoF8gImuUT0qREgucnMuRS4+Y1tzQjxART5OTz1EQEZSeA==","test0":"6+vr7O7u7/Hx8vT19vfr6+vs7u7v8fHy9PX29uzs7O3u7u/x8fP09fb37Ozt7e7v7/Hx8/T19vfo5OTk5OXm5+jp6urs8qBua2tpaWlsc2loZ2qlW0hIPjEuLVSMSkpGP1lYNTMxLy4vND8wMC0tVVk0MC8vPWtTTFVRSlJaWjUxODU5RUNCPkhBO1ZcMzA1NTQzMjIvNTk2VmxJSUlJSEZFQ0NHR0Ro7+/s7e3u8PDx8O7s6e3249XY1tfe4ODg1M/e9eJiPEVQTk5MTEhAPGbl7aGEh4+OkI6Pi4aEo+737Ojl187QzNDV4+js9/n18vHt6+jp6O7x8vT5+PP9/v7+/Ona3tni5vn6/Pz6+/n9+fT39vb5+vr65uLm5v764ebj6/r6+v39/fz9/v7+/f39/fr37+7w9v7////98vDy+PL19fX19vb29vb19vXz8fDv8PDw8fHx8fHx8fP29fX29vb29vb29vb29vf39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39w==","test1":"6+vr7O7u7/Hx8vT19vfr6+vs7u7v8fHy9PX29uzs7O3u7u/x8fP09fb37Ozt7e7v7/Hx8/T19vfo5OTk5OXm5+jp6urs8qBua2tpaWlsc2loZ2qlW0hIPjEuLVSMSkpGP1lYNTMxLy0vND8wMC0tVVk0MS8uNmRTT1VRSlJaWjUwODY2QkNCP0lEOlZcMzA1NTUzNDIyNzgzVGxJSUlJSEZFQ0RHR0Ro7+/s7u3u8PDx8O7s6e3249XZ19fe4ODg1M/e9eJiPERPTk5MTEhAPGbl7aGEh46OkI6PioaEo+737Ojm18/QzM/V4+js9/n18vHt6+jp6O7x8vT5+PP9/v7+/Ona3tni5vn6/Pz6+/n9+fT39vb5+vr65uLm5v764ebj6/r6+v39/fz9/v7+/f39/fr37+7w9v7////98vDy+PL19fX19vb29vb19vbz8fDv8PDw8fHx8fHx8fP19fX29vb29vb29vb29vf39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39w==","wallet":"7uHf6/b15d3f5eXv+Pjr2dXh6ebLztHOzdzq8sVnc3l4bEpJSUtKTmjBnUaDlpd4LCosNDJAa5mbRURCPS8wMktTPlROkpc+PDYvLTg2VWJRYVeTkzIwLy4xQkFAPUNBNY6TMzMzMzVBPT89Pj01jpMzPUlLS007PENOUFCUnDc+QkJLTzw9Q1NYVp7WfnR0c3JycHF2d3eA1vXy8fHx8PDu6+vs7O3y8+zr6Onr5I9ubm5uedfx6uHZ2uXcaE1ZWFRRxPXz9PPz8/Pq4+Pi4OXx8/Pz8/Pz8/Ly8u7p6u3w/f39/f398e3v7Orv7vH19fX19fXz8PDu6uru9/b29vPx7vXt8YpxcsP39/f39Oru9enykISCxPf39/f39/b05uPa39zj9vb19fb19fDWz9PVxd7u7+jl6eri7enj4+BpuO3v5+Lq6eLu6eLi4Xq+9vjx9Pj5+fn19/X27O/3+Obo7/v2797i4e3n9c6fmZmiusG9tpqZmZvNdj0rLEc/n549SS4tQ3eORT4/R0BmakFFQ0FIjw=="}
const $=(q,s=document)=>s.querySelector(q)
const help=$('#help')
const fallback=
[
 ["حسابي عم يفتح تطبيق غير دوري","تأكّدي إنك داخلة برقم حساب الشغل. إذا تبدّل دورك، سجّلي خروج وادخلي من جديد. إذا ظلّ الدور غلط، اطلبي من إدارة الفريق مراجعة ربط الحساب قبل أي تنزيل.","صلاحية دور مسوقة مشرفة خطأ تطبيق غلط ترقية"],
 ["التنزيل توقّف أو الملف ما بيفتح","افتحي التنزيلات بالمتصفّح وتحققي من اكتمال الملف. إذا توقّف، ثبّتي الاتصال وراجعي المساحة المتاحة قبل المحاولة من نفس الحساب. تجنّبي فتح نسختين من الملف.","التحميل علق نت انترنت مساحة ذاكرة بطيء تنزيل ناقص apk"],
 ["كيف بحدّث النسخة الموجودة؟","افتحي رابط حسابك من نفس جهاز أندرويد وقارني رقم الإصدار. بعد التحميل افتحي الملف واضغطي تحديث. إذا ظهر تعارض، احتفظي بالتطبيق الحالي وابعتي نص الخطأ للدعم.","تحديث اصدار قديم نسخة تعارض تثبيت"],
 ["ما وصلني رمز التحقّق","راجعي الرقم ورمز البلد والتغطية. انتظري انتهاء العدّاد قبل طلب رمز جديد، واستخدمي آخر رمز وصلك. ما تشاركي الرمز مع أي شخص.","رمز كود otp sms رسالة نسيان تسجيل الدخول ماعم يوصل"],
 ["عندي آيفون أو كمبيوتر","افتحي نسخة الويب من Safari أو المتصفّح على الكمبيوتر. للتحميل على أندرويد امسحي رمز الدخول بكاميرا موبايلك وسجّلي بحسابك عليه.","آيفون ايفون ايباد اي فون لابتوب جهاز ios سفاري متصفح ويب ويندوز qr كمبيوتر"],
 ["كيف بفتح التطبيق إذا كان مثبّت؟","من قائمة التطبيقات على الموبايل افتحي أيقونة المسوّقة أو المشرفة المطابقة لحسابك. إذا ما اشتغل، جرّبي الويب مؤقتًا.","مثبت موجود تنزيل فتح التطبيق"],
 ["ما بعرف كلمة المرور","استخدمي خيار استعادة كلمة المرور إذا ظهر في شاشة الدخول. إذا فقدتي الوصول للرقم، راجعي الإدارة من قناة التواصل المعتمدة لتحديثه من دون إنشاء حساب مكرّر.","نسيت باسورد سر كلمة مرور غيرت رقمي هاتف موبايل ماعم اقدر فوت"],
 ["حسابي بانتظار الموافقة","راجعي حالة طلبك مع مشرفة الفريق أو الإدارة. ما في داعي تعيدي التسجيل. بعد الموافقة حدّثي الحالة أو سجّلي الدخول من جديد.","معلق موقوف طلب تسجيل قبول موافقة حساب جديد رمز دعوة"],
 ["ظهر تحذير وقت التثبيت","توقّفي إذا ما تأكدتِ من مصدر الملف، وما تعطّلي حماية الجهاز. افتحي الويب مؤقتًا وابعتي نص التحذير لإدارة فريقك من دون أي رموز دخول.","محظور مصدر غير معروف حماية امان صلاحيات حظر تثبيت"],
 ["الزر ما بيفتح من واتساب أو فيسبوك","من قائمة المتصفّح الداخلي اختاري فتح في المتصفّح أو انسخي رابط الدخول إلى Chrome أو Safari. سجّلي الدخول من هناك.","واتس واتساب فيس انستا متصفح داخلي رابط صفحة بيضاء"],
 ["الجهاز بيقول إن التطبيق غير متوافق","استخدمي الويب مؤقتًا. احتفظي باسم إصدار أندرويد ونص رسالة الخطأ للدعم. ما تحذفي النسخة الحالية قبل ما تتأكدي من حفظ أي مسودّات.","اندرويد قديم متوافق يدعم غير مدعوم ملف تثبيت"],
 ["عندي أكتر من فريق","افتحي «فريقي» بحساب المشرفة، ثم بدّلي الفريق من داخله. إذا أحد الفرق ناقص، اطلبي مراجعة ربطه بحسابك.","فرق ادارة تبديل مشرفة مسوقات فريق ناقص"],
 ["الطلب انقطع وقت الإرسال","راجعي «طلباتي» وابحثي عن الطلب قبل ما تعيدي الإرسال. إذا ما اتّضحت النتيجة، راجعي الفريق بوقت المحاولة من دون نشر بيانات الزبونة.","ضعيف شبكة النت اتصال زبون طلب تكرار مكرر بطيء ارسال"],
 ["ما عم توصلني الإشعارات","راجعي إذن الإشعارات للتطبيق من إعدادات الجهاز، وافتحي مركز الإشعارات داخله للتأكد من آخر التحديثات.","تنبيهات اشعارات صوت صامت تنبيه"],
 ["ما ظهر عندي قسم من اللي شفته بالجولة","بعض المزايا بتعتمد على الدور وتفعيل الإدارة. تأكدي من إصدارك والفريق الحالي، واذكري اسم القسم للمشرفة إذا ما ظهر.","ميزة مفقود ناقص بلس اهداف تحديات اعلانات مكافات ارباح سعر تسعير"],
 ["ما في صوت أو الحركة بطيئة","اضغطي زر الصوت أعلى الصفحة وتحققي من مستوى صوت الوسائط. إذا الاتصال ضعيف، تنقّلي بين الصور يدويًا. تقليل الحركة بالجهاز بيخفّف المؤثرات.","صوت كتم فيلم فيديو صور حركة تقطيع انيميشن تعليق"],
 ["المشكلة بعدها موجودة","اضغطي «فحص جهازي» وانسخي ملخّص الفحص لإدارة فريقك مع نص المشكلة. راجعي الملخّص قبل إرساله، وما تضيفي كلمة مرور أو رمز تحقّق أو بيانات زبونة.","خدمة دعم مساعدة تواصل مشكلة ثانية اخرى"]
]
const revised=window.NCConfig?.effective?.() || {}
const faq=Array.isArray(revised.faq)?revised.faq:fallback
const topics=['role','download','update','otp','ios','installed','password','pending','warning','inapp','incompatible','teams','duplicate','notifications','missing','sound','unknown']
const hints=['تغير دوري ترقية رقوني تطبيق غلط تبدل الحساب عملت خروج','مساحة ذاكرة انترنت تحميل تنزيل علق apk توقف التحميل','تحديث تحديثات الإصدار أخر نسخة','رسالة رمز كود رسائل otp sms رساله وصل يوصل','آيفون سفاري آيباد iOS iphone كمبيوتر متصفّح لابتوب حاسوب','مثبت أساسا مثبت مسبقا فتحت فتح التطبيق تطبيق موجود','نسيت باسورد كلمة مرور سر استعادة رقمي موبايلي هاتف lost password','انتظار قبول الموافقة موافقه معلق موقوف تنشيط الحساب','تحذير تثبيت يثبت خطأ مثبت حظر محظور مصدر منع حماية موثوق','واتس واتساب فيسبوك انستا انستغرام فيس رابط داخلي الزر ما عم يفتح','متوافق متوافقه غير مدعوم بيدعم جهاز قديم','تبديل الفريق اختفى فريق ثاني عدة فرق','مكرر طلب مكرّر مرتين انقطع الطلب زبونة زبون','اشعار إشعارات اشعارات تنبيه تنبيهات بتوصلني','ميزة مخفية المزايا اختفى غايب قسم صلاحيات التسعير','صوت الصوت كتم موسيقى تقطيع بطيء الفيديو معلق حركة انيميشن تقيل','مساعدة دعم تواصل']
const explicit=[/دور[ي]? |ترقي|تطبيق غلط|غير تطبيق|تطبيق تاني|تغيرت صلاحيات/,/تنزيل|تحميل|مساح|ذاكر|ملف|داونلود|download/,/تحديث|احدث نسخه|حدث التطبيق/,/رمز|كود|otp|رساله|sms/,/ايفون|ايباد|كمبيوتر|سفاري|iphone|ios|حاسوب/,/عندي التطبيق|مثبت مسبقا|التطبيق موجود|مثبت اصلا|مثبت اساسا|تطبيق مثبت|افتح التطبيق/,/كلمه (ال)?(مرور|سر)|نسيت|باسورد|استعاد[هة]|غي.?رت رقمي/,/موافق|بانتظار|موقوف/,/تحذير|محظور|مانع|غير موثوق|حظر|مصدر|مثبت|تثبيت|يثبت|install/,/واتس|فيسبوك|انستا|انستغرام|داخل التطبيق|واتساب|whatsapp/,/متوافق|غير مدعوم|ما بيدعم/,/فريق تاني|تبديل.*فريق|اكثر من فريق|اكتر من فريق/,/انقطع.*الطلب|طلب.*(انقطع|مرتين|مكرر)|تكرر.*طلب/,/اشعار|تنبيه|تنبيهات/,/قسم|ميز[هة]|ما ظهر|مخفي|اختف/,/موسيقي|صوت|فيديو|حرك[هة]|بطيء|تقطيع/,/تواصل|الدعم/]
const blocks=['راجعي الحساب','راجعي التنزيلات','راجعي التحديث','راجعي الرقم','افتحي نسخة الويب','افتحي التطبيق','استعادة الدخول','راجعي حالة الطلب','راجعي مصدر الملف','افتحي المتصفّح','جرّبي نسخة الويب','راجعي الفريق','راجعي سجلّ الطلبات','راجعي إعدادات الإشعارات','راجعي الصلاحيات','راجعي الصوت والحركة','جهّزي ملخّصًا']
const normal=s=>String(s).toLowerCase().normalize('NFKD').replace(/[\u064b-\u065fـ]/g,'').replace(/[إآأ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/[^a-z0-9\u0621-\u064a]+/g,' ').trim()
const words=s=>normal(s).split(' ').map(w=>w.replace(/^و?ال/,'')).filter(w=>w.length>2&&!['مشكل','عندي','مشكله','بدي','عملي','على','علي','بس','التطبيق','على','الي','انا','فيه','عندي','حاول','حاولت','صرت','ناتشر','عندي','علي','عملي','ممكن','هلق'].includes(w))
const score=(q,a,h,i)=>{
 const phrase=normal(q)
 if(!phrase)return 0
 const title=normal(a),keys=normal(h),ww=words(phrase)
 let s=title===phrase?50:0
 if(title.includes(phrase)&&phrase.length>2)s+=7
 if(explicit[i]?.test(phrase))s+=10
 if(i===5&&explicit[5].test(phrase)&&!/غير مثبت|ما عم|لم يتم/.test(phrase))s+=13
 if(i===10&&/متوافق/.test(phrase)||i===8&&/تحذير|مثبت|منع|حظر/.test(phrase)||i===3&&/رمز|كود|otp/.test(phrase)||i===13&&/اشعار/.test(phrase))s+=9
 for(const w of ww)if(w!=='تطبيق'&&w!=='عملي'&&w!=='مشكله'&&w!=='حساب'){
    if(title.includes(w))s+=4
    if(keys.includes(w))s+=2
 }
 return s
}
function rank(query,items=faq){
 const active=normal(query)
 return items.map(([q,,h],idx)=>{
   const base=items===fallback?idx:fallback.findIndex(r=>r[0]===q)
   return {idx,score:active?score(active,q,(h||'')+' '+(hints[base]||''),base):1}
 }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.idx-b.idx).map(x=>x.idx)
}
function device(){
 const ua=navigator.userAgent,ios=/iPhone|iPad|iPod/i.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
 const id=/Android/i.test(ua)?'android':ios?'ios':'web'
 const connection=navigator.connection
 return {id,name:{android:'أندرويد',ios:'آيفون أو آيباد',web:'متصفّح ويب'}[id],online:navigator.onLine!==false,
 inner:/FBAN|FBAV|Instagram|WhatsApp|; wv\)|Line\/|TikTok/i.test(ua),
 slow:connection?.saveData||/^(slow-2g|2g)$/.test(connection?.effectiveType||''),lite:document.documentElement.dataset.lite==='true',
 standalone:matchMedia('(display-mode: standalone)').matches||navigator.standalone===true}
}
const action=(id,html,cls='cr-btn',props='')=>'<button type="button" class="'+cls+'" data-care="'+id+'" '+props+'>'+html+'</button>'
const ico=(id,icon,label,cls='cr-square')=>action(id,I(icon),cls,'title="'+E(label)+'" aria-label="'+E(label)+'"')
const line=(id,icon,label,sublabel='')=>action(id,'<i>'+I(icon)+'</i><span>'+label+(sublabel?'<small>'+sublabel+'</small>':'')+'</span>'+I('left'),'cr-row')
const note=(html,ic='info')=>'<div class="cr-note">'+I(ic)+'<span>'+html+'</span></div>'
const heading=(s,h)=>'<div class="cr-intro"><h3>'+s+'</h3><p>'+h+'</p></div>'
const allowedText=t=>!/[<>@]|https?:\/\/|(?:[0-9٠-٩۰-۹][.\s-]*){3,}|\S{70}/i.test(t)
const initial=()=>({attempts:new Set(),active:-1,query:'',row:0,diagnosed:false,details:[],draft:'',masked:null})
let dialog,state=initial(),imageState=null,recognizer=null,abort=null,ticket=0,expanded=false
const setStatus=s=>{
 const status=dialog?.querySelector('.cr-status')
 if(!status)return
 status.textContent=s;status.hidden=!s
 const parent=dialog.querySelector('.nc-body')
 if(s&&status.getBoundingClientRect().bottom>parent.getBoundingClientRect().bottom)
   parent.scrollTo({top:parent.scrollHeight,behavior:NC.reduced()?'instant':'smooth'})
}
const clearImage=()=>{if(imageState?.base)imageState.base.width=0;imageState=null}
function stopVoice(){
 stopReading()
 const r=recognizer
 recognizer=null
 if(r){r.onresult=r.onend=r.onerror=null;try{r.abort()}catch{}}
}
const destroy=()=>{++ticket;stopVoice();abort?.abort();abort=null;clearImage();state=initial();dialog=null}
// Native dialog.close queues its close event. Drop the old session even on immediate re-entry.
const fresh=()=>{if(dialog&&!dialog.open)destroy()}
const flip=(title,html,foot='',mode='other')=>{
 stopVoice();abort?.abort();abort=null
 if(mode!=='ai')state.masked=null
 if(mode!=='image'&&imageState)clearImage()
 ++ticket
 state.mode=mode
 if(!dialog?.open){
    const host=NC.modal({title,body:'<div></div>',footer:'<div></div>',className:'care-modal',width:565,
      onClose(){if(host===dialog)destroy()}})
    dialog=host
    dialog.addEventListener('click',onClick)
    dialog.addEventListener('submit',onSubmit)
    dialog.addEventListener('change',onChange)
    dialog.addEventListener('input',onInput)
    dialog.addEventListener('keydown',e=>{
     if(state.mode!=='walk'||e.altKey||e.ctrlKey||e.metaKey)return
     if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
       e.preventDefault()
       if(!e.repeat)drawStep(state.step+(e.key==='ArrowLeft'?1:-1))
     }
    })
    dialog.addEventListener('close',()=>{if(dialog===host)destroy()})
 }else $('.nc-title',dialog).textContent=title
 dialog.dataset.view=mode
 dialog.style.setProperty('--dialog-w',mode==='walk'?'775px':mode==='library'?'660px':'565px')
 const body=$('.nc-body',dialog),footer=$('.nc-foot',dialog)
 body.innerHTML='<div class="cr-body">'+html+'<p class="cr-status" role="status" hidden></p></div>'
 footer.innerHTML=foot?'<div class="cr-foot">'+foot+'</div>':''
 footer.hidden=!foot
 body.scrollTop=0
 const target=$('.nc-title',dialog);target.tabIndex=-1;target.focus({preventScroll:true})
}
function initPanel(){
 if(!help)return
 help.classList.add('care-wrap')
 help.innerHTML='<div class="nc-wrap cr-grid"><div class="cr-aside"><div class="cr-eyebrow">'+I('help')+' مركز المساعدة</div><h2>وين علقتِ؟</h2><p>من تسجيل الدخول لأول طلب، منمشي معك خطوة بخطوة.</p><div class="cr-offer">'+action('ask','<span class="cr-orbit">'+L(42,'idle')+'</span><span>احكي مع المساعد<small>اكتبي، احكي، أو فرجيني لقطة</small></span>'+I('left'),'cr-ask')+action('check',I('shield')+' فحص الجهاز','cr-alt')+action('guide',I('phone')+' دليل التثبيت','cr-alt')+action('library',I('eye')+' فرجيني كيف'+'<small>٢١ شاشة من التطبيقين</small>'+I('left'),'cr-panelhow')+'</div></div><div class="cr-faq"><div class="cr-search">'+I('search')+'<input type="search" maxlength="90" autocomplete="off" aria-label="ابحثي في الحلول" placeholder="جرّبي «ما وصلني الرمز»">'+ico('reset-search','close','مسح البحث','cr-clear')+'</div><div class="cr-match" role="status"></div><div class="cr-list"></div>'+action('more','المزيد','cr-link cr-more')+'</div></div>'
 help.addEventListener('click',onClick)
 $('.cr-search input',help).addEventListener('input',renderFAQ)
 $('.cr-list',help).addEventListener('toggle',event=>{if(event.target.open){for(const d of help.querySelectorAll('details'))if(d!==event.target)NC.fold(d,false)}},true)
 renderFAQ()
 const fab=document.createElement('button')
 fab.type='button';fab.className='cr-fab';fab.setAttribute('aria-label','مساعد ناتشر كير');fab.title='مساعد ناتشر كير'
 fab.innerHTML='<span>'+L(38,'idle')+'</span><b>'+I('message')+'</b>'
 fab.hidden=true
 fab.addEventListener('click',()=>NC.assist())
 document.body.append(fab)
 const hero=$('#home')
 const watch=()=>{fab.hidden=help.hidden||help.offsetHeight===0||(hero?hero.getBoundingClientRect().bottom>80:scrollY<400)||help.getBoundingClientRect().top<innerHeight&&help.getBoundingClientRect().bottom>0}
 if('IntersectionObserver' in window){
  const ob=new IntersectionObserver(watch,{threshold:[0,.05,.5,1]})
  if(hero)ob.observe(hero)
  ob.observe(help)
 }else addEventListener('scroll',watch,{passive:true})
 watch()
}
function renderFAQ(){
 const input=$('.cr-search input',help),q=input.value.trim(),entries=rank(q)
 const visible=expanded||q?entries:entries.slice(0,5)
 $('.cr-clear',help).hidden=!q
 $('.cr-match',help).textContent=q?(entries.length?'عدد النتائج '+entries.length:'ما لقينا جواب مطابق. جرّبي كلمة أقصر أو اسألي المساعد.'):''
 $('.cr-list',help).innerHTML=visible.map(i=>'<details><summary>'+E(faq[i][0])+'<i>'+I('plus')+'</i></summary><div><p>'+E(faq[i][1])+'</p>'+action('follow-'+i,'لسّه عالقة؟ خلّينا نتابع '+I('left'),'cr-link')+'</div></details>').join('')||action('ask',I('message')+' اسألي المساعد','cr-btn')
 const btn=$('.cr-more',help)
 btn.hidden=!!q||entries.length<=5
 btn.innerHTML=expanded?'أسئلة أقل '+I('up'):'كل الأسئلة ('+entries.length+') '+I('down')
 btn.setAttribute('aria-expanded',String(expanded))
}
function access(mode){
 if(typeof NC.install==='function')return NC.install(mode)
 // A failed optional UI module must not break access to the account.
 location.assign(LOGIN)
}
function diagnostics(){
 const d=device()
 state.diagnosed=true
 const lines=[['phone','نوع الجهاز',d.name,true],['globe','الاتصال حسب المتصفّح',d.online?'في اتصال بشبكة':'بلا اتصال',d.online],
 ['link','طريقة العرض',d.inner?'متصفّح داخلي محتمل':d.standalone?'تطبيق ويب':'متصفّح الجهاز',!d.inner],
 ['leaf','تخفيف البيانات',d.lite?'الوضع الخفيف مفعّل':d.slow?'الاتصال محدود':'الوضع المعتاد',!d.slow||d.lite]]
 state.details=lines.map(([,a,b])=>a+' — '+b)
 const explain=!d.online?'جرّبي شبكة تانية، وبعدها أعيدي الفحص.':d.inner?'من القائمة افتحي رابط الدخول بمتصفّح الجهاز، أو انسخيه والصقيه هناك.':d.slow?'إذا كان الاتصال ضعيف فيك تكمّلي على الويب.':d.id==='android'?'حضّري مساحة كافية للتثبيت. إذا التطبيق عندك أصلًا افتحيه من أيقونته.':'على هالجهاز فيك تتابعي من الويب.'
 flip('فحص الجهاز','<div class="cr-reportstatus">'+L(44,'success')+'<div><b>نتيجة الفحص المحلي</b><p>'+explain+'</p></div></div><ul class="cr-results">'+lines.map(([ic,t,s,ok],j)=>'<li style="--j:'+j+'">'+I(ic)+'<span>'+t+'</span><strong>'+s+'</strong>'+I(ok?'check':'info')+'</li>').join('')+'</ul>'+note('النتيجة مبنيّة على إشارات المتصفّح. ما في وصول للحساب أو خادم الشركة أو سعة الجهاز أو التطبيقات المثبّتة.','shield')+line('report','copy','ملخّص للدعم')+line('ask','message','ساعديني بالخطوة الجاية'),
  (d.online?action('access',I('phone')+' '+E(NC.config.cta)):action('check',I('refresh')+' إعادة الفحص'))+(d.online?ico('check','refresh','إعادة الفحص'):''),'check')
}
const nextSteps=[
 ['راجعي الحساب','في نسخة الويب، تأكّدي إنك داخلة بنفس حساب الشغل. إذا تغيّر دورك، احفظي شغلك وسجّلي خروج ودخول من جديد.','إذا الدور لسه غلط، توقّفي عن التنزيل واطلبي من إدارة فريقك مراجعة ربط الحساب.'],
 ['تنزيل الملف','افتحي قائمة «التنزيلات» بالمتصفّح. إذا الملف متوقّف، جرّبي «استئناف» إذا ظهر الزر، مع اتصال ثابت.','راجعي المساحة المتاحة من إعدادات الجهاز، وارجعي لرابط حسابك إذا بدك تعيدي المحاولة. عند تحذير أمني توقّفي وراجعي الإدارة.'],
 ['تحديث التطبيق','قارني رقم الإصدار من معلومات التطبيق مع الرقم الظاهر بعد تسجيل دخولك بحساب الشغل.','إذا متاح إصدار أحدث لنفس الدور، نزّليه واختاري «تحديث». عند التعارض، توقّفي واحتفظي بالنسخة الحالية.'],
 ['رمز التحقّق','راجعي الرقم ورمز البلد داخل شاشة الدخول، وتأكّدي من التغطية والرسائل المحظورة. ما تكتبي الرمز هون.','انتظري انتهاء العدّاد قبل إعادة الطلب. استخدمي آخر رمز وصلك ضمن شاشة الدخول فقط.'],
 ['المتابعة من المتصفّح','افتحي نسخة الويب من Safari على آيفون أو المتصفّح على الكمبيوتر وسجّلي بحسابك.','للوصول السريع من آيفون فيك تضيفي الموقع إلى الشاشة الرئيسية من قائمة المشاركة.'],
 ['فتح التطبيق','من قائمة التطبيقات على الموبايل افتحي أيقونة المسوّقة أو المشرفة المطابقة لحسابك.','إذا ما اشتغل، جرّبي نسخة الويب مؤقتًا وراجعي توفر تحديث لنفس الحساب.'],
 ['استعادة الدخول','افتحي شاشة الدخول الرسمية، واضغطي «نسيتِ كلمة المرور؟» إذا ظهرت. اتّبعي تعليمات التحقق هناك.','إذا فقدتي الوصول للرقم، راجعي الإدارة من القناة المعتمدة. تجنّبي إنشاء حساب مكرّر وإرسال رموز التحقّق لأي شخص.'],
 ['حالة الموافقة','راجعي حالة الانضمام من نفس الحساب مع مشرفة الفريق أو الإدارة. ما في داعي تعيدي التسجيل.','بعد تأكيد الموافقة، حدّثي الحالة أو سجّلي الدخول من جديد.'],
 ['تعذّر التثبيت','إذا ظهر تحذير توقّفي وخلي حماية الجهاز مفعّلة. تأكّدي إن الملف من المسار الرسمي ومخصّص لحسابك.','إذا استمرّ الخطأ احتفظي بأي نسخة سابقة واستخدمي الويب مؤقتًا. شاركي نص الخطأ مع إدارة فريقك بعد إزالة البيانات الخاصة.'],
 ['الرابط داخل تطبيق تاني','افتحي قائمة واتساب أو فيسبوك واضغطي «فتح في المتصفّح» إذا ظهر.','إذا ما ظهر، انسخي رابط الدخول الرسمي من هون والصقيه ضمن Chrome أو Safari.'],
 ['جهاز غير متوافق','استخدمي الويب مؤقتًا. لا تحذفي أي نسخة مثبتة فيها مسودّات غير محفوظة.','راجعي إصدار نظامك من إعدادات الجهاز وجهّزي نص الخطأ للدعم من دون أي بيانات خاصة.'],
 ['الفرق المرتبطة','افتحي «فريقي» من حساب المشرفة. من قائمة الفريق انتقلي للفريق المطلوب.','إذا ما ظهر الفريق، راجعي الإدارة لتأكيد الارتباط قبل ما تتابعي الطلب.'],
 ['إرسال الطلب','قبل إعادة الإرسال افتحي «طلباتي»، ودوري على الطلب وتحقّقي من حالته.','إذا النتيجة مو واضحة، راجعي فريقك بوقت المحاولة. ما تعيدي الإرسال قبل التأكّد من النتيجة.'],
 ['تنبيهات التطبيق','راجعي إذن الإشعارات من إعدادات التطبيق على الجهاز ووضع عدم الإزعاج.','افتحي مركز الإشعارات داخل التطبيق لتشوفي آخر التحديثات وراجعي الاتصال.'],
 ['قسم غير ظاهر','تأكّدي من الإصدار والفريق المرتبط بحسابك. بعض الأقسام بتختلف باختلاف الصلاحيات.','تواصلي مع المشرفة واذكري اسم القسم للتحقّق من تفعيله.'],
 ['الصوت والحركة','من أعلى الصفحة فعّلي الصوت واضغطي زر تشغيل، وراجعي مستوى صوت الوسائط بالجهاز.','إذا الحركة بطيئة أو الإنترنت محدود، خفّفي الحركة وتصفّحي الشاشات يدويًا.']
]
function composer(){
 return '<form class="cr-compose" autocomplete="off">'+ico('attach','camera','إرفاق لقطة شاشة')+ico('voice','mic','وصف المشكلة بصوتك')+
 '<input type="text" dir="rtl" maxlength="220" aria-label="سؤالك للمساعدة" placeholder="اكتبي شو صار…" enterkeyhint="send" autocomplete="off" value="'+E(state.draft||'')+'">'+
 '<button type="submit" class="cr-send" aria-label="أرسلي للمساعد المحلي">'+I('send')+'</button></form>'
}
function suggestions(indexes=[1,3,6,0]){
 return '<div class="cr-suggestions">'+indexes.map(i=>action('issue-'+i,E(fallback[i][0]),'cr-pill')).join('')+'</div>'
}
function bubble(text,me=false){return '<div class="cr-bubble'+(me?' cr-me':'')+'">'+text+'</div>'}
function assist(raw=''){
 if(typeof raw==='string'&&raw.trim())return reply(raw)
 if(state.active>=0)return state.row>2?escalate():advise()
 const feedback=previous?line('resume','refresh','كمّلي من محل ما وقفتي',E(nextSteps[previous.id][0])):''
 const start='<div class="cr-greeting">'+L(44,'idle')+'<div><h3>كيف فيني ساعدك؟</h3><p>مساعدة محلّية من دليل التطبيقين</p></div></div>'
 const choice=NC.browseHint?.()
 const useful=choice?'<div class="b42-advice">'+line(...choice)+'</div>':''
 flip('المساعدة خطوة بخطوة',start+feedback+useful+bubble('احكيلي وين علقتِ. خلي رقمك وكلمة المرور ورمز التحقّق إلِك.')+
  '<div class="cr-double">'+lessonCTA('library')+action('directory',I('spark')+' جرّبي المزايا','cr-show')+'</div>'+suggestions()+
  '<div class="cr-links">'+line('check','shield','افحصي جهازي')+line('report','message','جهّزي تذكرة دعم')+historyLink()+'</div>'+
  (AI_ENABLED?action('cloud',I('spark')+' اقتراح بالذكاء الاصطناعي','cr-link'):''),composer(),'ask')
}
function reply(value){
 const text=String(value).normalize('NFKC').replace(/[\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,220)
 if(!text){setStatus('اكتبي وصف قصير للمشكلة.');return}
 if(!allowedText(text)){state.draft='';const f=$('.cr-compose input',dialog||document);if(f)f.value=''
   if(!dialog)assist();setStatus('جرّبي وصف بدون أرقام أو روابط أو بيانات شخصية.');NC.fx('error');return}
 state.draft='';state.hint='';state.query=text
 // A download request opens the neutral login gateway even when a job title is named.
 const command=normal(text)
 if(/^(?:how|show me)(?: [a-z]+)?$/.test(command))return showHow(command.split(' ').at(-1))
 if(state.active>=0&&/^(الحمد لله )?(انحلت|مشي الحال|زبط|زبطت|اشتغلت|تمام انحلت|صارت تمام)$/.test(command))return resolved()
 if(/^(?:(?:بدي|وين|كيف|من وين|ممكن|عطيني) )?(?:(?:بقدر|فيني) )?(?:احمل|حمل|انزل|نزل|رابط|رابط تحميل|رابط تنزيل|تنزيل|تحميل|download)(?: (?:ال)?(?:تطبيق|برنامج|حسابي|مسوقه|مشرفه|تطبيقي|اندرويد|ناتشر|كير|apk)){0,4}$/.test(command)){
    state.active=-1;state.query='';NC.access();return
 }
 if(/^(لسه|بعدني|ما زبط|ما زبطت|نفس المشكله|جربت|ما مشي الحال|لسه عالقه|بعدني عالقه|ما انحلت|جربتها)$/.test(command)&&state.active>=0){again();return}
 if(/^(تذكره|تذكره دعم|بدي تذكره|بدي احكي مع الدعم|تواصل مع الدعم)$/.test(command))return report()
 if(/^(تذاكري|تذاكر الدعم)$/.test(command))return ticketList()
 if(/^(شو بتعملي|المزايا|التجارب|شو فيني جرب)$/.test(command))return directory()
 if(routeQuery(command,text))return
 const ids=rank(text,fallback)
 let known=ids.find(i=>i!==16)
 if(/(ما.*(ثبت|يثبت|ينثبت)|تعذر.*تثبيت|مو مثبت|غير مثبت|لم يتم تثبيت|مشكله في التثبيت)/.test(command))known=8
 else if(/مكرر|انقطع.*طلب|طلب.*(مرتين|انقطع|مكرر)|رجع.*طلب/.test(command))known=12
 else if(/التطبيق موجود|كيف بفتح التطبيق|مثبت عندي|عندي التطبيق مثبت/.test(command))known=5
 const match=rank(text).find(i=>!fallback.some(r=>r[0]===faq[i][0]))
 if(known===undefined&&match!==undefined)return customHelp(match)
 if(known===undefined||/^(هلا|مرحبا|مساعده|صباح الخير|السلام عليكم|مرحبا بدي اسال)$/.test(normal(text))){
   state.active=-1
   flip('مساعد ناتشر كير',bubble(E(text),true)+bubble('ممكن تحدّدي وين وقفتِ؟ اختاري أقرب موضوع أو اكتبي نص الخطأ بدون أي بيانات خاصة.')+suggestions([1,8,3,6,0,2,4,13])+line('check','shield','فحص الجهاز')+line('report','copy','المشكلة مختلفة'),composer(),'ask')
   return
 }
 issue(known,text)
}
function customHelp(idx){
 const item=faq[idx];if(!item)return
 state.active=-1;state.custom=true
 flip('مساعدة من الدليل',bubble(E(item[0]),true)+bubble(E(item[1]))+choices()+
 line('check','shield','فحص الجهاز')+line('report','copy','ملخّص للدعم'),composer(),'custom')
}
function issue(id,query=''){
 if(id<0||id>16)return
 if(id===16)return report()
 if(state.active>=0&&state.active!==id)state.attempts.clear()
 state.active=id;state.row=1;state.query=query;state.custom=false;state.hint=''
 const last=attemptLog.get(id)
 if(last){
    state.row=last.row
    state.attempts=new Set([...state.attempts,...last.tried])
    if(state.row>2)return escalate()
    state.hint='منكمّل من آخر خطوة جرّبتيها بهالصفحة.'
 }
 advise()
}
const choices=()=>'<div class="cr-choices">'+action('resolved',I('check')+' انحلّت','cr-mini')+action('again','لسّه عالقة '+I('left'),'cr-mini cr-negative')+'</div>'
function advise(){
 const id=state.active
 if(id<0)return assist()
 const [label,s1,s2]=nextSteps[id],last=state.row===2
 const hint=state.hint||contextHint(id)
 const diagnosis=hint?note(E(hint),'info'):''
 const tools=[1,2,4,8,10].includes(id)?line('guide','phone',id===4?'دليل الإضافة للشاشة الرئيسية':'دليل التثبيت والتحديث'):id===9?line('copy-login','copy','نسخ رابط الدخول'):id===15?'':line('access','user','الوصول لحسابي')
 const earlier=last?'<details class="cr-previous"><summary>الخطوة السابقة '+I('down')+'</summary><p>'+s1+'</p></details>':''
 flip('مساعد ناتشر كير',diagnosis+bubble(E(state.query||fallback[id][0]),true)+earlier+
  bubble('<span class="cr-marker">'+L(26,'idle')+label+' · '+(last?'٢':'١')+' من ٢</span>'+E(last?s2:s1))+choices()+
 '<div class="cr-links">'+(topicToWalk(id)?line('how-'+topicToWalk(id),'eye','فرجيني كيف'):'')+tools+(last?line('report','message','تذكرة للدعم'):line('check','shield','فحص الجهاز'))+'</div>'+
 action('new','مشكلة تانية','cr-link'),composer(),'ask')
}
function tried(step){
 if(state.active>=0)state.attempts.add(blocks[state.active]+' · الخطوة '+(step===2?'٢':'١'))
 else if(state.custom)state.attempts.add('مراجعة جواب من مركز المساعدة')
}
function again(){
 tried(state.row)
 if(state.custom)return report()
 state.row=Math.min(3,state.row+1)
 saveProgress()
 if(state.row>2)escalate()
 else advise()
}
function resolved(){
 NC.track('helped',{section:'help'})
 if(previous?.id===state.active)previous=null
 attemptLog.delete(state.active)
 tried(state.row)
 NC.fx('done')
 flip('خلصنا الخطوات','<div class="cr-success">'+L(74,'success')+'<h3>الحمد لله، انحلّت!</h3><p>فيك ترجعي لصفحة التطبيقات أو نساعدك بسؤال تاني.</p></div>',
 action('close',I('check')+' تمّ')+action('new','سؤال تاني','cr-mini'),'done')
}
// Percentage rectangles [centre X, centre Y, width, height]. Anchors are on approved real application images.
const stories={
 browse:['المعرض',/المعرض|التشكيل|المجموعات|الاقسام/,'catalog',[
 [50,12,96,8,'دوّري على المنتج','بخانة البحث فوق اكتبي اسم المنتج أو جزء منه.'],
 [50,31,94,27,'افتحي المجموعة','المجموعة الموسمية بتجمع منتجات قريبة من بعضها.'],
 [83,55,33,13,'شوفي اقتراحات التسعير','من «ساعدني» فيك تبدئي خطة لسعر المبيع.']]],
 catalog:['المنتجات',/الكتالوج|المنتجات|قائمه المنتجات|اضافه سريعه|بحث.*منتج/,'basket',[
 [70,12,59,8,'ابحثي بالاسم','اكتبي جزء من الاسم وشوفي المنتجات المطابقة.'],
 [55,20,91,8,'ضيّقي البحث','اختاري المجموعة أو افتحي الفلاتر فوق لتحديد النتائج.'],
 [77,74,39,8,'أضيفي بسرعة','افتحي «إضافة سريعة» لتعدّلي الربح والكمية قبل الإضافة.']]],
 price:['التسعير',/تسعير|سعر المبيع|شرائح|نسبه الربح|تسعر|اسعر|سعر منتج/,'review',[
 [50,17,96,8,'اختاري طريقة التسعير','فيكي تثبّتي قيمة الربح أو تحسبيها كنسبة.'],
 [50,33,96,12,'قارني الشرائح','اختاري ربح خفيف أو متوسط أو أعلى وشوفي سعر الزبونة.'],
 [61,96,74,7,'راجعي قبل الحفظ','افتحي مراجعة الأسعار لتتأكدي من المنتجات اللي رح تتغيّر.']]],
 review:['مراجعة الأسعار',/مراجعه الاسعار|تاكيد الحفظ|سعر الزبون|اسعار الزباين/,'price',[
 [67,32,64,7,'فلترِي التغييرات','قارني «التغييرات» مع المنتجات اللي ضلّ سعرها ثابت.'],
 [54,47,85,23,'قارني السعرين','راجعي كلفة المنتج والسعر السابق والجديد عند الزبونة.'],
 [50,93,93,13,'احفظي أو ارجعي','إذا كل شي صحيح أكّدي الحفظ. بدك تعديل؟ ارجعي للمعاينة.']]],
 spf:['تفاصيل المنتج',/تفاصيل المنتج|صور[ه]? المنتج|احفظ.*صور|واقي|شارك.*منتج/,'basket',[
 [23,12,30,8,'كبّري الصورة أو نزّليها','فوق الصورة في زرين للتكبير وحفظ الصورة على جهازك.'],
 [50,66,96,16,'شوفي سعر الزبونة','عدّلي الربح من الوسط وتأكّدي من السعر بالجهة اليسرى.'],
 [31,93,58,8,'كمّلي عالسلّة','اضغطي «أضيفي إلى السلة» بعد ما تراجعي السعر النهائي.']]],
 basket:['السلّة',/السله|الكميه|اضيف المنتج|اضيفي للسله|حذف منتج/,'orders',[
 [57,50,34,10,'اضبطي ربح القطعة','اكتبي قيمة الربح أو غيّريها بزرّي الزيادة والنقصان.'],
 [27,82,46,10,'عدّلي الكميّة','علامة الزائد بتضيف قطعة، والناقص بيشيل قطعة. راقبي حدّ الكميّة.'],
 [50,94,95,11,'راجعي الإجمالي','طابقي الإجمالي مع الكميّة قبل ما تضغطي «أضيفي إلى السلة».']]],
 orders:['طلباتي',/طلبات[ي]?|وين طلبي|تتبع|توصيل|حاله الطلب/,'wallet',[
 [65,12,66,8,'دوّري على طلب','استخدمي رقم الطلب داخل التطبيق، وخلي الرقم إلِك.'],
 [65,19,68,8,'حدّدي الطلبات','جرّبي فلتر آخر سبعة أيام أو الطلبات اللي بدها متابعة.'],
 [50,40,94,23,'راجعي حالة الطلب','على بطاقة الطلب بتلاقي حالته والمبلغ والربح المتوقّع.']]],
 wallet:['رصيدي المالي',/رصيد|محفظه|سحب|حركه ماليه|كشف حركات/,'plus',[
 [50,23,94,31,'راجعي الرصيد المتاح','راقبي الرصيد المتاح للسحب والمبلغ المحجوز بشكل منفصل.'],
 [50,46,95,8,'اختاري السجلّ','تنقّلي بين كشف الحركات وطلبات السحب.'],
 [50,62,95,16,'فلترِي الحركات','حدّدي الفترة أو ابحثي برقم الطلب داخل التطبيق.']]],
 plus:['مكافآتي',/نقاط|بلس|مستواي|مكافاتي|قرص الجوائز|plus/,'targets',[
 [50,24,94,14,'شوفي مستواك','على بطاقتك بتلاقي رصيد النقاط ونقاط الإنجاز.'],
 [50,45,93,12,'استكشفي المكافآت','افتحي قرص الجوائز أو مستوى الإنجاز أو رصيد النقاط.'],
 [51,35,33,8,'روحي لأهدافي','من تبويب «أهدافي» فيك تتابعي الهدف اللي حطيتيه.']]],
 targets:['أهدافي',/اهدافي|هدفي|هدف شخصي|ادخار|خطه توفير|حلمي/,'finish',[
 [50,28,94,14,'حدّدي نوع الهدف','قارني أهدافك الخاصة بأهداف الفريق والمسابقة.'],
 [52,57,94,20,'افتحي تفاصيل الهدف','اختاري البطاقة لحتى تشوفي تفاصيل الهدف والموعد.'],
 [50,77,94,19,'تابعي التقدّم','قارني المبلغ المحقّق مع الهدف والنسبة المتبقّية.']]],
 finish:['قصة إنجازي',/قصه انجاز|انجازي|مشاركه الانجاز|شاركي انجاز/,'targets',[
 [49,63,92,33,'راجعي محطاتك','تأكدي من فترة الإنجاز والتقدّم قبل المشاركة.'],
 [49,87,93,11,'اختاري شو بيظهر','إذا بدك تحافظي على خصوصية المبلغ فعّلي «أخفي الرقم».'],
 [50,96,94,7,'راجعي المشاركة','افتحي المشاركة واختاري الوجهة بنفسك بعد مراجعة التفاصيل.']]],
 protect:['الأمان',/حمايه الحساب|الامان|اخفي.*(ربح|مبلغ|رصيد)|تغيير كلمه المرور/,'wallet',[
 [50,14,93,9,'غيّري كلمة المرور','افتحي خيار تغيير كلمة المرور من حسابك فقط.'],
 [50,28,93,16,'حدّدي شو بدك تخفي','راجعي شرح حماية الحساب قبل تغيير عرض المبالغ.'],
 [17,40,22,9,'اخفي المبالغ','فعّلي المفتاح لإخفاء الأرباح والمبالغ عند عرض الشاشة.']]],
 team:['فريقي',/فريقي|احصائيات الفريق|متابعه المسوقات|اداء الفريق/,'finance',[
 [50,17,94,8,'حدّدي الفترة','بدّلي بين أسبوع وشهر وتسعين يوم للمقارنة.'],
 [50,30,94,14,'تابعي نشاط الفريق','شوفي عدد الطلبات والمبيعات والمسوّقات ضمن الفترة.'],
 [75,72,42,9,'افتحي تفاصيل الأرباح','من بطاقة حصتك بالإشراف فيك تراجعي تفاصيل الأرباح.']]],
 finance:['أرباح الفريق',/ارباح الفريق|حصتي|الاشراف|ربح الفريق|كشف حسابي|ربح الاشراف/,'team',[
 [50,26,95,8,'اختاري فترة الحساب','غيّري الفترة لحتى تقارني الأرقام بنفس النطاق الزمني.'],
 [50,44,95,29,'راجعي مكوّنات الربح','قارني الصافي مع المضاف لرصيدك والمرتجعات.'],
 [53,74,88,9,'افتحي الكشف المناسب','تفاصيل الأرباح بتشرح حصّة الفريق. من كشف حسابك بتراجعي حركتك.']]],
 invite:['دعوة مسوّقة',/دعوه|رمز الانضمام|اضيف مسوقه|كود الفريق|انضمام مسوقه/,'switch',[
 [50,11,93,8,'تأكدي من اسم الفريق','قبل ما تبعتي دعوة اختاري الفريق الصحيح من حسابك.'],
 [50,44,92,10,'راجعي رمز الانضمام','زرّ «نسخ» بينسخ رمز الدعوة لمشاركته مع المسوّقة المقصودة.'],
 [50,52,90,8,'شاركي الدعوة','استخدمي زر المشاركة وراجعي المستلِمة قبل أي إرسال.']]],
 switch:['تبديل الفريق',/تبديل الفريق|اختيار الفريق|اكتر من فريق|فريق ثاني|بدل.*فريق/,'invite',[
 [50,61,93,10,'افتحي «اختاري الفريق»','من أعلى إدارة الفريق اضغطي تبديل. هاي نافذة الفرق المرتبطة بحسابك.'],
 [50,71,93,10,'تعرّفي على الفريق الحالي','الصف الملوّن بعلامة صح هو الفريق اللي عم تشتغلي عليه.'],
 [50,81,93,10,'انتقلي لفريقك الآخر','اضغطي صف الفريق المطلوب وتأكدي من اسمه بعد الرجوع.']]],
 gift:['مكافآت المسوّقات',/مكافات الفريق|مكافاه لمسوقه|ارسال مكافاه|المكافات المرسله|سجل المكافات/,'team',[
 [49,18,95,8,'افتحي المكافآت','من قسم المسوّقات اختاري تبويب المكافآت.'],
 [49,46,94,22,'دقّقي بالسجلّ','ابحثي باسم المسوّقة داخل التطبيق وحدّدي الفترة ونوع المكافأة.'],
 [50,26,94,8,'راجعي المكافأة الجديدة','افتَحي «إرسال مكافأة» وتحقّقي من المسوّقة والقيمة قبل التأكيد.']]],
 assist:['طلبات الدعم',/طلبات الدعم|دعم الفريق|دعم مسوقه|طلبات من الفريق/,'team',[
 [51,51,94,8,'راجعي عدد الطلبات','في قسم «طلبات دعم من فريقك» بتشوفي كم طلب بحاجة متابعة.'],
 [51,65,94,21,'اقرئي سبب الطلب','راجعي حالة طلب المسوّقة وسبب طلب المساندة.'],
 [51,80,91,8,'أكّدي التواصل','استخدمي «تمّ التواصل» بعد التواصل الفعلي مع المسوّقة.']]],
 newgoal:['تحدّي الفريق',/هدف الفريق|تحدي للفريق|تحدي الفريق|انشئ تحدي|مسابقه الفريق/,'team',[
 [50,25,94,9,'سمّي التحدّي','اختاري عنوانًا قصيرًا ومفهومًا لكل الفريق.'],
 [50,52,94,31,'حدّدي مقياس النجاح','اختاري عدد الطلبات أو المبيعات أو القطع حسب هدفك.'],
 [50,87,94,18,'احفظي مسودّة','حدّدي الهدف لكل مسوّقة واحفظي المسودّة للمراجعة.']]],
 social:['ربط صفحة',/ربط|صفحه فيسبوك|صفحه انستا|اضيف صفحه|اربط صفحتي/,'ads',[
 [50,64,94,8,'اختاري المنصّة','إذا ميزة الإعلان مفعّلة عندك، حدّدي فيسبوك أو إنستغرام.'],
 [50,75,94,9,'اكتبي اسم الصفحة','استخدمي اسم الصفحة اللي معك إذن تديريها.'],
 [50,86,94,9,'الصقي رابط الصفحة','راجعي رابط الصفحة الرسمي. ما في داعي تكتبي كلمة المرور هون.']]],
 ads:['الإعلانات',/الاعلان|ترويج|مول اعلان|اعلان|حمله/,'social',[
 [50,13,94,8,'حدّدي طريقة الترويج','اختاري ترويج سريع أو متقدّم حسب احتياجك.'],
 [50,28,91,11,'راجعي المراحل','تابعي مؤشّر الخطوات قبل ما تكمّلي طلب الإعلان.'],
 [50,72,95,44,'اختاري هدفك','حدّدي رسائل أو زيارات أو وصول. راجعي الإعدادات قبل المتابعة.']]]
}
const storyNames=Object.keys(stories)
const storyFor=query=>storyNames.find(k=>stories[k][1].test(normal(query)))
const appShots=()=>storyNames.map((slug,i)=>({slug,heading:stories[slug][0],app:i<12?'المسوّقة':'المشرفة'}))
const lessonCTA=(slug,txt='فرجيني كيف')=>action('how-'+slug,I('eye')+txt,'cr-show')
const arabic=n=>String(n).replace(/[0-9]/g,c=>'٠١٢٣٤٥٦٧٨٩'[c])
const localVoice=()=>{
 const voices=window.speechSynthesis?.getVoices?.().filter(v=>v.localService&&/^ar([-_]|$)/i.test(v.lang))||[]
 return voices.find(v=>/^ar[-_]SY/i.test(v.lang))||voices[0]
}
let spoken=null
function stopReading(){
 if(spoken){
   spoken.onend=spoken.onerror=null;spoken=null
   try{window.speechSynthesis.cancel()}catch{}
 }
 if(dialog){
   const b=$('[data-care="read"]',dialog)
   if(b){b.innerHTML=I('sound')+' اسمعي الشرح';b.setAttribute('aria-pressed','false')}
 }
}
function readStep(){
 if(spoken){stopReading();return}
 const voice=localVoice()
 if(!NC.sound()){setStatus('الصوت مكتوم من إعدادات الصفحة. فيك تتابعي بالنص.');return}
 if(!voice||!window.SpeechSynthesisUtterance){setStatus('ما لقينا صوت عربي محلّي على هالجهاز. فيك تتابعي الشرح المكتوب.');return}
 const [, , , ,title,description]=stories[state.lesson][3][state.step]
 try{
   spoken=new SpeechSynthesisUtterance(title+'. '+description)
   spoken.lang=voice.lang;spoken.voice=voice;spoken.rate=.97
   spoken.onend=stopReading
   spoken.onerror=()=>{stopReading();setStatus('تعذّر تشغيل الصوت المحلي، الشرح المكتوب متاح.')}
   const b=$('[data-care="read"]',dialog);b.innerHTML=I('mute')+' وقّفي القراءة';b.setAttribute('aria-pressed','true')
   window.speechSynthesis.speak(spoken)
 }catch{stopReading();setStatus('تعذّر تشغيل الصوت على هالجهاز.')}
}
function lessonLibrary(){
 flip('فرجيني كيف',heading('شو حابّة تتعلّمي؟','شوفي الخطوات على شاشة التطبيق. فيكي تتصفّحي كل الشروحات، وتطبيقك بيتحدّد من حسابك.')+
 '<div class="cr-search cr-library">'+I('search')+'<input type="search" placeholder="متل التسعير أو الفريق" aria-label="ابحثي بالشروحات" autocomplete="off" maxlength="70"></div><div class="cr-lessons"></div>',
 action('return-help',I('right')+' المساعدة','cr-mini')+action('access',I('phone')+' '+E(NC.config.cta)),'library')
 lessonFilter('')
}
function lessonFilter(text){
 const shots=appShots().filter(o=>!text||normal(o.heading+' '+o.app).includes(normal(text))||stories[o.slug][1].test(normal(text)))
 $('.cr-lessons',dialog).innerHTML=shots.length?shots.map(({slug,heading,app},i)=>action('how-'+slug,'<span class="cr-thumb"><img src="'+E(NC.shot(slug))+'" loading="lazy" alt=""></span><span><small>'+app+'</small><b>'+E(heading)+'</b></span>'+I('left'),'cr-choice')).join(''):note('ما لقينا شاشة بهالاسم. جرّبي كلمة تانية أو ارجعي للمساعدة.')
}
function showHow(slug){
 fresh()
 if(!Object.hasOwn(stories,slug))return lessonLibrary()
 state.lesson=slug;state.step=0
 const [title]=stories[slug],app=storyNames.indexOf(slug)<12?'المسوّقة':'المشرفة'
 NC.track('how',{section:'help'})
 // Hotspots always use the reviewed capture. A replacement in the marketing tour may have a different layout.
 const src=E(NC.shot(slug))
 const body='<div class="cr-walk"><div class="cr-walkcopy"><div class="cr-guidepin">'+L(31,'idle')+'<span>تطبيق '+app+' · '+E(title)+'</span></div>'+
 '<div class="cr-stops">'+[0,1,2].map(n=>action('step-'+n,'<span></span>','cr-stop','aria-label="الخطوة '+arabic(n+1)+'"')).join('')+'</div>'+
 '<div class="cr-say" aria-live="polite" aria-atomic="true"></div>'+
 '<div class="cr-loupe" aria-hidden="true"><img alt="" src="'+src+'"></div>'+
 '<div class="cr-walktools">'+action('read',I('sound')+' اسمعي الشرح','cr-link','aria-pressed="false"')+
 action('magnify',I('expand')+' تكبير','cr-link cr-magnify','aria-pressed="false"')+
 action('walk-issue',I('help')+' علقتِ؟','cr-link')+'</div></div>'+
 '<div class="cr-devicecase"><div class="cr-glass"><img alt="شاشة '+E(title)+' من التطبيق" width="780" height="1600" src="'+src+'">'+
 action('next-step','<span class="cr-dot"></span>','cr-beam','aria-label="تابعي من المكان المحدّد"')+'</div></div></div>'
 flip('فرجيني كيف',body,action('prev-step',I('right')+' الشروحات','cr-mini')+action('next-step','التالي '+I('left'))+ico('access','phone',NC.config.cta),'walk')
 const img=$('.cr-glass img',dialog)
 img.addEventListener('error',()=>{
   if(state.mode!=='walk'||!img.isConnected)return
   $('.cr-devicecase',dialog).innerHTML=note('تعذّر عرض الصورة. فيكي تكمّلي من النص.')+action('reload-story','أعيدي المحاولة','cr-mini')
   $('.cr-loupe',dialog).hidden=true
 })
 drawStep(0)
}
function drawStep(index){
 if(state.mode!=='walk')return
 if(index<0)return lessonLibrary()
 if(index>2)return endWalk()
 stopReading()
 const [x,y,w,h,title,detail]=stories[state.lesson][3][index]
 const dir=index>=state.step?1:-1
 state.step=index
 const bright=$('.cr-beam',dialog)
 if(bright){
  bright.style.left=x-w/2+'%';bright.style.top=y-h/2+'%';bright.style.width=w+'%';bright.style.height=h+'%'
  bright.classList.toggle('cr-top',y>80)
  bright.setAttribute('aria-label',title+'، كمّلي الشرح')
 }
 const box=$('.cr-loupe',dialog)
 const image=$('img',box)
 const area=Math.min(100,Math.max(50,w+9))
 const cut=Math.min(38,Math.max(14,h+3.5))
 const left=Math.max(0,Math.min(100-area,x-area/2))
 const top=Math.max(0,Math.min(100-cut,y-cut/2))
 box.style.aspectRatio=(area*780)/(cut*1600)
 image.style.width=10000/area+'%'
 image.style.top=-top/cut*100+'%';image.style.left=-left/area*100+'%'
 const say=$('.cr-say',dialog)
 say.innerHTML='<h3><span>'+arabic(index+1)+'</span>'+E(title)+'</h3><p>'+E(detail)+'</p>'
 NC.play(say,[{opacity:.1,transform:'translateX('+(-14*dir)+'px)'},{opacity:1,transform:'none'}],300)
 dialog.querySelectorAll('.cr-stop').forEach((el,i)=>{
   el.setAttribute('aria-current',i===index?'step':'false')
   el.classList.toggle('cr-past',i<=index)
 })
 $('.cr-foot [data-care="prev-step"]',dialog).innerHTML=I('right')+(index===0?' الشروحات':' السابق')
 $('.cr-foot [data-care="next-step"]',dialog).innerHTML=index===2?'خلصنا '+I('check'):'التالي '+I('left')
 $('.nc-body',dialog).scrollTop=0
 setStatus('')
 if(index>0)NC.fx('swipe')
}
function magnify(){
 if(state.mode!=='walk')return
 const root=$('.cr-walk',dialog),b=$('[data-care="magnify"]',dialog)
 const open=root.classList.toggle('cr-zoomed')
 b.setAttribute('aria-pressed',String(open))
 b.innerHTML=open?I('phone')+' الشاشة':I('expand')+' تكبير'
 NC.fx('pop')
}
function endWalk(){
 const [title,,next]=stories[state.lesson]
 state.attempts.add('شرح '+title)
 flip('فرجيني كيف','<div class="cr-success">'+L(64,'success')+'<h3>خلص شرح '+E(title)+'</h3><p>هاي جولة على لقطات التطبيق. ما تغيّر أي شي بحسابك.</p></div>'+
 line('how-'+next,'eye','شوفي كمان '+E(stories[next][0]))+line('reload-story','refresh','عيدي الشرح')+line('walk-issue','message','بعدني بحاجة مساعدة'),
 action('library',I('right')+' الشروحات','cr-mini')+action('access',I('phone')+' '+E(NC.config.cta)),'walk-end')
 NC.fx('done')
}
function whyStuck(){
 const slug=state.lesson
 if(slug)state.attempts.add('مراجعة شاشة '+stories[slug][0])
 const likely={orders:12,assist:11,team:11,switch:11,invite:11,protect:6}[slug]??14
 flip('توقّفنا بهالخطوة',heading('شو اللي صار معك؟',slug?'مكمّلين من شاشة «'+E(stories[slug][0])+'». ما في داعي تعيدي الشرح.':'خبريني وين علقتِ.')+
  line('issue-'+likely,'help',E(nextSteps[likely][0]))+line('issue-2','refresh','نسختي شكلها غير')+line('attach','camera','بدي أفرجيكي لقطة')+line('report','message','بدي جهّز تذكرة دعم'),composer(),'ask')
}
const entryPoints=[
 ['sale','cart','يوم المسوّقة','challenge','sale',/يوم المسوقه|تحدي البيع/],
 ['team','team','يوم المشرفة','challenge','team',/يوم المشرفه|تحدي الاشراف/],
 ['pair','link','تجربة مشتركة','challenge','pair',/تجربه مشتركه|الثنائي|مع بعض/],
 ['order','bag','أوّل طلب','startOrder',null,/جرب.*طلب|اول طلب/],
 ['shop','home','متجري','shop',null,/متجري|متجر/],
 ['ad','image','صمّمي إعلان','createAd',null,/تصميم اعلان|صمم.*اعلان/],
 ['dream','target','هدف الربح','dream',null,/هدف الربح|حلمي/],
 ['calc','chart','حاسبة الربح','calc',null,/حاسبه|حساب الربح|احسب.*ربح/],
 ['spin','gift','قرص الجوائز','spin',null,/قرص الجوائز|عجله/],
 ['install','phone','مركز التثبيت','install',null,/دليل التثبيت|مركز التثبيت/],
 ['tour','play','جولة التطبيقات','tour',0,/جوله التطبيقات/],
 ['garden','leaf','المزايا','go','bloom',/زهره المزايا/],
 ['path','target','مسار التطور','go','growth',/مسار التطور/]
]
function launchModule(id){
 const route=entryPoints.find(o=>o[0]===id)
 if(!route||typeof NC[route[3]]!=='function'){setStatus('هالتجربة مو متاحة حاليًا. ارجعي للدليل أو جرّبي بعد شوي.');return}
 const [,,,name,arg]=route
 if(dialog?.open)dialog.close()
 if(name==='tour')NC.tour(0,0)
 else if(arg===null)NC[name]()
 else NC[name](arg)
}
function directory(){
 flip('تجارب ناتشر كير',heading('وين بدك تروحي؟','من هون فيك تفتحي تجارب الصفحة. كل شي هون للتدريب.')+
 '<div class="cr-directory">'+entryPoints.map(([key,icon,title])=>action('launch-'+key,I(icon)+title,'cr-mini')).join('')+'</div>',
 action('return-help',I('right')+' المساعدة','cr-mini')+action('access',I('phone')+' '+E(NC.config.cta)),'directory')
}
function routeQuery(command,raw){
 const direct=/فرجيني|فرجيني كيف|ورجيني|كيف ب|كيف فيني|شرح|اشرح|علمني|وين بلاقي|وين الاقي|فهميني|ارني/.test(command)
 const matching=storyFor(command)
 const entry=entryPoints.find(e=>e[5].test(command))
 if(/^(فرجيني|ورجيني|فرجيني كيف|ورجيني كيف|كل الشروحات|الشروحات)$/.test(command)){lessonLibrary();return true}
 if(entry||matching&&(direct||!/(خطا|تعذر|مشكله|مكرر|انقطع|ما عم|ما ب|مش ظاهر|مو ظاهر|نسيت|ما ظهر|ما عم يفتح)/.test(command))){
  const route=entry?line('launch-'+entry[0],entry[1],entry[2]):''
  const visual=matching?line('how-'+matching,'eye','فرجيني كيف · '+stories[matching][0],'٣ خطوات على شاشة التطبيق'):''
  state.active=-1
  flip('مساعد ناتشر كير',bubble(E(raw),true)+bubble('تفضّلي، فيكي تشوفي الخطوات أو تسأليني عن أي مشكلة.')+visual+route+line('library','search','كل الشروحات')+line('report','message','بعدني عالقة'),composer(),'ask')
  return true
 }
 return false
}

// Memory lives for this open page. Only public labels and step codes survive dialog closure.
let previous=null
const cases=[]
const attemptLog=new Map()
const secureId=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('')
function saveProgress(){
 if(state.active<0||state.active>15)return
 const entry={id:state.active,row:state.row,tried:[...state.attempts]}
 attemptLog.set(state.active,entry);previous=entry
}
function resume(){
 if(!previous)return assist()
 state.active=previous.id;state.row=previous.row;state.query='';state.attempts=new Set(previous.tried)
 state.hint='كمّلنا من مكان ما وقفتي بهالصفحة. ما احتفظنا بسؤالك أو صورك.'
 if(state.row>2)escalate()
 else advise()
}
function contextHint(id){
 const d=device()
 if(!d.online)return 'المتصفّح شايف الشبكة مقطوعة. فيكي تتابعي الشرح المخزّن هون قبل ما ترجعي تجربي.'
 if([1,2,4,5,8,9,10].includes(id)){
  if(d.inner)return 'ممكن تكوني بمتصفّح داخل تطبيق تاني. انسخي الرابط وافتحيه بمتصفّح الجهاز.'
  if(d.id==='ios')return 'على آيفون أو آيباد تابعي بنسخة الويب من Safari. ملف أندرويد ما بيشتغل على جهازك.'
  if(d.id==='web')return 'إذا عم تستخدمي الكمبيوتر، افتحي الويب أو امسحي رمز الدخول بالموبايل.'
  if(d.slow)return 'في إشارة لاتصال بطيء أو توفير بيانات. جرّبي شبكة مستقرة قبل تحميل الملف.'
 }
 if(id===12&&d.slow)return 'الاتصال عندك ممكن يكون بطيء. تأكدي إنّو الطلب ما تسجّل قبل ما تعيدي المحاولة.'
 return ''
}
function escalate(){
 const id=state.active
 const reason=topicToWalk(id)
 const deviceHelp=[1,2,4,5,8,9,10].includes(id)
 const routing=deviceHelp?line('guide','phone','مركز التثبيت والتحديث'):reason?line('how-'+reason,'eye','فرجيني كيف · '+stories[reason][0]):line('check','shield','افحصي جهازي')
 const steps=Array.from(state.attempts)
 flip('متابعة الحل',heading('جرّبنا الخطوتين',id>=0?'ضلّ موضوع «'+nextSteps[id][0]+'» بحاجة متابعة. خلّينا نختار خطوة مختلفة.':'حضّري ملخّص من دون أي بيانات دخول.')+
 '<details class="cr-previous"><summary>شو جرّبنا؟ '+I('down')+'</summary>'+steps.map(label=>'<p>'+E(label)+'</p>').join('')+'</details>'+
 routing+line('attach','camera','قارني الشاشة بلقطة')+line('restart','refresh','راجعي أول خطوة من جديد')+
 '<p class="cr-fine">منحتفظ بأسماء الخطوات طول ما الصفحة مفتوحة. بعد التحديث بتنمسح.</p>',
 action('report',I('message')+' جهّزي تذكرة دعم')+action('new','سؤال تاني','cr-mini'),'escalation')
}
function topicToWalk(id){
 return ({6:'protect',11:'switch',12:'orders',14:'browse'})[id]
}
const historyLink=()=>cases.length?line('cases','mail','تذاكري بهالصفحة','عددها '+arabic(cases.length)):''
const draftTopic=()=>topics[state.active]||'unknown'
const draftLabel=()=>state.active>=0?nextSteps[state.active][0]:state.lesson?stories[state.lesson][0]:'مساعدة عامة'
function report(edit=false){
 NC.track('report')
 const d=device()
 const rows=state.diagnosed?state.details:[d.name,d.online?'متّصلة بشبكة بحسب المتصفّح':'بلا اتصال بحسب المتصفّح']
 const steps=Array.from(state.attempts).slice(-10)
 if(!edit||!state.report){
  state.report=['NatureCare — '+draftLabel(),...rows,steps.length?'خطوات راجعتها':'ما في خطوات مسجّلة لحدّ الآن',...steps.map(t=>'• '+t)].join('\n')
  state.requestId=secureId()
  state.draftTopic=draftTopic()
  state.draftTitle=draftLabel()
 }
 const link=action('return-help',I('right')+' الرجوع للمساعدة','cr-link')
 flip('مسودّة الدعم',heading('راجعي الملخّص','عدّلي التفاصيل قبل المتابعة. لا تكتبي اسم، رقم، رابط، كلمة مرور أو رمز تحقّق.')+
 '<label class="cr-write"><b>وصف المشكلة</b><textarea maxlength="680" rows="6" spellcheck="false" autocorrect="off" autocomplete="off" aria-describedby="cr-tip">'+E(state.report)+'</textarea><small id="cr-tip" aria-live="polite"></small></label>'+
 note('ما أضفنا أسئلتك أو الصور أو الصوت. النسخ والحفظ عندك فقط.','shield')+link+historyLink(),
 action('review-ticket',I('message')+' مراجعة التذكرة')+ico('copy-report','copy','نسخ الملخّص')+ico('download-report','download','تنزيل ملف نصّي'),'report')
 validateDraft()
}
function safeDraft(value){
 const v=value.trim().normalize('NFKC')
 if(v.length<8||v.length>680)return 'اكتبي وصف من ٨ إلى ٦٨٠ حرف.'
 if(!allowedText(v)||/[\u0000-\u0009\u000b-\u001f\u202a-\u202e\u2066-\u2069]|www\.|\.[a-z]{2,}|:\/\/|\+\s*\d|(?:[\p{Number}][^\p{Letter}]{0,3}){3,}/iu.test(v))return 'امسحي أي أرقام طويلة، روابط أو رموز خاصة قبل المتابعة.'
 if(/(?:باسورد|رمزي|كلمة مروري|كلمه سري|password|token|secret|pin)\s*[=: ]/i.test(v))return 'امسحي أي معلومات سرّية من الوصف.'
 return ''
}
function validateDraft(){
 const input=$('.cr-write textarea',dialog)
 if(!input)return false
 const text=input.value
 if(state.report!==text){state.requestId=secureId();state.report=text}
 const reason=safeDraft(text)
 $('#cr-tip',dialog).textContent=reason||arabic(text.length)+' من ٦٨٠ حرف'
 input.setAttribute('aria-invalid',String(!!reason))
 dialog.querySelectorAll('.cr-foot button').forEach(el=>el.disabled=!!reason)
 return !reason
}
function reviewTicket(){
 if(!validateDraft())return
 const explanation=TICKETS_ENABLED?'رح يُرسل هالنص وفئة المشكلة عبر حسابك لخدمة الدعم. ما في صور أو تسجيلات مرفقة.':'هالملخّص بيضلّ بهالصفحة لوقت التحديث. فيك تنسخيه أو تنزّليه وتبعتيه للدعم بنفسك.'
 const agreement=TICKETS_ENABLED?'راجعت الوصف وبوافق على إرساله لخدمة الدعم عبر حسابي.':'راجعت الوصف وبوافق على حفظ هالتذكرة مؤقّتًا بهالصفحة بس.'
 flip('مراجعة التذكرة',heading(E(state.draftTitle),explanation)+'<pre class="cr-pre">'+E(state.report)+'</pre>'+
 '<label class="cr-consent"><input id="cr-ticket-ok" type="checkbox"><span>'+agreement+'</span></label>'+
 '<label class="cr-consent"><input id="cr-ticket-category" type="checkbox"><span>أضيفي نوع المشكلة فقط للإحصاءات على جهازي، من دون نصّها.</span></label>',
 action('create-ticket',I('send')+(TICKETS_ENABLED?' إرسال للدعم':' حفظ مسوّدة التذكرة'),'cr-btn','disabled')+
 action('edit-ticket',I('edit')+' تعديل','cr-mini'),'review-ticket')
}
async function submitTicket(){
 if(!$('#cr-ticket-ok',dialog)?.checked||abort||safeDraft(state.report))return
 const key=state.requestId
 const label=state.draftTitle
 const body=state.report.trim().normalize('NFKC')
 const kind=state.draftTopic
 const faults=$('#cr-ticket-category',dialog).checked
 const b=$('[data-care="create-ticket"]',dialog)
 const c=$('[data-care="edit-ticket"]',dialog)
 const stamp=++ticket
 const ctl=new AbortController();abort=ctl
 const expires=setTimeout(()=>ctl.abort(),13000)
 b.disabled=c.disabled=true
 dialog.querySelectorAll('.cr-consent input').forEach(x=>x.disabled=true)
 b.innerHTML=L(28,'loading')+' تجهيز التذكرة'
 try{
   let id
   if(TICKETS_ENABLED){
    const result=await fetch('/api/nc-ticket',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'x-nc-help':'on-request','content-type':'application/json'},signal:ctl.signal,
     body:JSON.stringify({requestId:key,topic:kind,body,consent:true})})
    if(!result.ok)throw new Error('unavailable')
    const data=await result.json()
    if(!/^NC-[A-Z0-9]{8,24}$/.test(data.id)||!['created','existing'].includes(data.status))throw new Error('invalid-response')
    id=data.id
   }else id='DEMO-'+key.slice(-8).toUpperCase()
   if(stamp!==ticket)return
   let created=cases.find(a=>a.key===key)
   if(!created){
    created={id,body,kind,label,key,at:new Date().toLocaleTimeString('ar-SY',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Damascus'})}
    cases.unshift(created)
    if(cases.length>10)cases.pop()
    if(faults)NC.track('fault',{fault:kind})
    NC.track('ticket',{section:'help'})
   }
   state.report=''
   ticketCard(created)
   NC.fx('done')
 }catch{
   if(stamp!==ticket)return
   b.innerHTML=I('refresh')+' إعادة المحاولة'
   c.disabled=false
   dialog.querySelectorAll('.cr-consent input').forEach(x=>{x.disabled=false;x.checked=false})
   setStatus('تعذّر تأكيد تسجيل التذكرة. الوصف بعده موجود، فيك تنسخيه أو تعيدي المحاولة بعد الموافقة.')
   NC.fx('error')
 }finally{clearTimeout(expires);if(stamp===ticket)abort=null}
}
function ticketCard(item){
 if(!item)return ticketList()
 state.caseId=item.key
 state.report=item.body
 const detail=TICKETS_ENABLED?'استلمت خدمة الدعم التذكرة.':'ما انبعت شي للدعم. احتفظي بنسخة إذا بدك ترجعي إلها بعد تحديث الصفحة.'
 flip(TICKETS_ENABLED?'تذكرة الدعم':'مسوّدة التذكرة','<article class="cr-receipt"><header>'+L(52,'success')+'<div><strong>'+(TICKETS_ENABLED?'تمّ التسجيل':'انحفظت مؤقّتًا')+'</strong><small>'+E(item.at)+' · دمشق</small></div></header>'+
  '<div><h3>'+E(item.label)+'</h3><bdi dir="ltr">'+E(item.id)+'</bdi><p>'+detail+'</p></div><details class="cr-previous"><summary>تفاصيل التذكرة '+I('down')+'</summary><pre class="cr-pre">'+E(item.body)+'</pre></details></article>'+
  line('repeat-ticket','edit','عدّلي نسخة جديدة')+line('remove-ticket','trash','امسحي النسخة من هالصفحة'),
  action('cases',I('mail')+' تذاكري')+ico('copy-report','copy','نسخ النص')+ico('download-report','download','تنزيل الملخّص'),'case')
}
function ticketList(){
 flip('تذاكري',heading('تذاكر هالصفحة','آخر عشر تذاكر بهالزيارة. بتختفي من هون وقت تحديث الصفحة.')+
   (cases.length?cases.map((item,i)=>line('case-'+i,'mail',E(item.label),'<bdi dir="ltr">'+E(item.id)+'</bdi> · '+E(item.at))).join(''):note('ما في تذاكر بهالصفحة.')),
  action('new','الرجوع للمساعدة'),'cases')
}
function leaveCase(){
 flip('مسح النسخة',heading('بدك تمسحي النسخة المحلية؟','رح ينحذف ملخّصها من هالصفحة. النسخ اللي نزّلتيها عندك بتضلّ متل ما هي.'),
  action('erase-ticket',I('trash')+' امسحي النسخة')+action('keep-ticket','خليها','cr-mini'),'erase')
}

function shareReport(){
 const link=document.createElement('a')
 const url=URL.createObjectURL(new Blob(['\uFEFF'+state.report],{type:'text/plain;charset=utf-8'}))
 link.href=url;link.download='NatureCare-Support.txt';document.body.append(link);link.click();link.remove()
 setTimeout(()=>URL.revokeObjectURL(url),3500)
 setStatus('طلبنا حفظ الملف من المتصفّح. فيك كمان تنسخي النص.')
}
async function copyText(str){
 const t=ticket
 try{await navigator.clipboard.writeText(str);if(t===ticket){setStatus('تمّ النسخ.');NC.fx('ok')}}
 catch{
   if(t!==ticket)return
   const f=document.createElement('textarea')
   f.readOnly=true;f.value=str;f.className='cr-clipboard';f.setAttribute('aria-label','حدّدي النص لنسخه')
   $('.cr-body',dialog).append(f);f.focus();f.select()
   setStatus('النسخ التلقائي غير متاح. انسخي النص المحدّد يدويًا.')
 }
}
const recognition=window.SpeechRecognition||window.webkitSpeechRecognition
function voiceInfo(){
 const able=recognition&&device().online
 const message=able?'إذا وافقتِ، رح يطلب المتصفّح إذن الميكروفون. ممكن يرسل صوتك لخدمة تعرّف خارجية لكتابة الكلام. رح تراجعي النص قبل استخدامه، وما منخزّن تسجيل.':'الإملاء الصوتي مو متاح حاليًا. جرّبي متصفّح بيدعم التعرّف على الكلام مع اتصال، أو اكتبي سؤالك.'
 flip('الإملاء الصوتي','<div class="cr-talk">'+I('mic')+'</div>'+heading('احكي بالشامي',message)+note('ما تذكري اسمك أو رقمك أو أي رمز خاص.','shield'),
 (able?action('listen',I('mic')+' موافقة، ابدئي'):'')+action('return-help','الكتابة','cr-mini'),'voice')
}
function listen(){
 if(!recognition||recognizer)return
 const t=ticket
 const fail=()=>{if(t!==ticket)return;stopVoice();$('.cr-talk',dialog).classList.remove('cr-recording');setStatus('ما قدرنا نسمع الكلام. راجعي إذن الميكروفون أو ارجعي للكتابة.');const b=$('[data-care="stop"]',dialog);if(b){b.dataset.care='listen';b.innerHTML=I('mic')+' إعادة المحاولة'}}
 try{
   const r=new recognition()
   recognizer=r;r.lang='ar-SY';r.maxAlternatives=1;r.interimResults=false;r.continuous=false
   r.onstart=()=>{if(t===ticket&&r===recognizer){$('.cr-talk',dialog).classList.add('cr-recording');setStatus('عم اسمعك…')}}
   r.onresult=e=>{
     if(t!==ticket||recognizer!==r)return
     const text=e.results?.[0]?.[0]?.transcript||''
     stopVoice()
     if(!text.trim()||!allowedText(text)){fail();return}
     state.draft=text.slice(0,220);assist();setStatus('راجعي النص وعدّليه قبل ما تضغطي إرسال.')
     $('.cr-compose input',dialog)?.focus()
   }
   r.onerror=fail;r.onend=()=>{if(recognizer===r)fail()}
   const btn=$('[data-care="listen"]',dialog);btn.dataset.care='stop';btn.innerHTML=I('mute')+' إيقاف الإملاء'
   setStatus('بانتظار إذن الميكروفون…')
   r.start()
 }catch{fail()}
}
function attach(){
 clearImage()
 flip('مراجعة لقطة شاشة',heading('خلي معلوماتك إلك','فينا نقارن شكل الشاشة بـ٢١ لقطة من التطبيقين ومثالين للدخول، هون على جهازك. الفحص ما بيقرأ نص الرسائل وما بيشخّص سبب الخطأ من الصورة وحدها.')+
  '<label class="cr-drop">'+I('image')+'<b>اختاري لقطة</b><small>PNG أو JPG أو WebP حتى ٦ م.ب</small><input type="file" aria-label="اختاري لقطة" accept="image/png,image/jpeg,image/webp"></label>'+note('رح تضلّ الصورة بهالنافذة، وبتنحذف عند الإغلاق. اخفي الأسماء والأرقام وأي رموز ظاهرة قبل الفحص.','shield'),
  action('cancel-image',I('right')+' رجوع','cr-mini'),'attach')
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)stopReading()
 if(document.hidden&&recognizer){
   stopVoice();assist();setStatus('أوقفنا الإملاء بعد مغادرة الصفحة. فيك تعيدي المحاولة.')
 }
})
// Validate dimensions before allocating decoded pixels. A decoder still verifies the complete format.
function dimensions(u){
 const d=new DataView(u.buffer)
 if(d.getUint32(0)===0x89504e47&&d.getUint32(4)===0x0d0a1a0a&&d.getUint32(12)===0x49484452)return [d.getUint32(16),d.getUint32(20)]
 if(d.getUint16(0)===0xffd8){
   let p=2
   while(p+9<u.length){
    if(u[p++]!==255)break
    while(u[p]===255)p++
    const marker=u[p++],len=d.getUint16(p)
    if(len<2||p+len>u.length||marker===0xda)break
    if([192,193,194].includes(marker))return [d.getUint16(p+5),d.getUint16(p+3)]
    p+=len
   }
 }
 if(d.getUint32(0)===0x52494646&&d.getUint32(8)===0x57454250){
   const kind=d.getUint32(12)
   if(kind===0x56503858)return [1+(d.getUint32(24,true)&0xffffff),1+(d.getUint32(27,true)&0xffffff)]
   if(kind===0x56503820)return [d.getUint16(26,true)&16383,d.getUint16(28,true)&16383]
   if(kind===0x5650384c)return [1+(d.getUint32(21,true)&16383),1+(d.getUint32(21,true)>>14&16383)]
 }
 return [0,0]
}
async function chooseImage(file){
 if(!file)return
 if(!['image/jpeg','image/webp','image/png'].includes(file.type)||file.size>6*1024*1024){
    setStatus('جرّبي صورة PNG أو JPG أو WebP أصغر من ٦ م.ب.');return
 }
 const t=++ticket
 const input=$('.cr-drop input',dialog)
 input.disabled=true;$('.cr-drop b',dialog).innerHTML=L(33,'loading')+' تجهيز المعاينة'
 let bitmap
 try{
   const [w,h]=dimensions(new Uint8Array(await file.arrayBuffer()))
   if(!w||!h||w*h>18000000||Math.max(w,h)>12800||Math.min(w,h)<40)throw Error('size')
   bitmap=await createImageBitmap(file)
   if(ticket!==t)return
   const scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height))
   const base=document.createElement('canvas')
   base.width=Math.round(bitmap.width*scale);base.height=Math.round(bitmap.height*scale)
   base.getContext('2d').drawImage(bitmap,0,0,base.width,base.height)
   imageState={base,rects:[[0,0,base.width,base.height*.1],[0,base.height*.94,base.width,base.height*.06]]}
   previewImage()
 }catch{
   if(ticket!==t)return
   $('.cr-drop b',dialog).textContent='اختاري لقطة';input.disabled=false
   setStatus('تعذّر تجهيز اللقطة. جرّبي لقطة أصغر وظاهرة بوضوح أو ارجعي للكتابة.')
 }finally{bitmap?.close?.()}
}
function previewImage(){
 if(!imageState)return attach()
 flip('اخفي المعلومات الخاصة','<p>غطّينا طرفَي اللقطة مبدئيًا. اسحبي بإصبعك لتغطية الأسماء والأرقام والرموز، وراجعي الصورة قبل الموافقة.</p>'+
 '<canvas class="cr-canvas" aria-label="معاينة اللقطة المحلية"></canvas><div class="cr-safe">'+action('cover-top','أعلى الصورة','cr-pill')+action('cover-bottom','أسفل الصورة','cr-pill')+action('undo','تراجع','cr-pill')+ico('cancel-image','trash','حذف الصورة')+'</div>'+
 '<label class="cr-consent"><input type="checkbox" id="cr-yes"> أخفيت البيانات الخاصة وأوافق على فحص اللقطة محليًا.</label>',
 action('analyse',I('search')+' فحص اللقطة','cr-btn','disabled')+action('attach','تبديل','cr-mini'),'image')
 const canvas=$('.cr-canvas',dialog),{base,rects}=imageState
 canvas.width=base.width;canvas.height=base.height
 paintImage()
 const pos=e=>{const r=canvas.getBoundingClientRect();return [Math.max(0,Math.min(base.width,(e.clientX-r.x)*base.width/r.width)),Math.max(0,Math.min(base.height,(e.clientY-r.y)*base.height/r.height))]}
 let start
 const box=e=>{const [x,y]=pos(e);return [Math.min(x,start[0])-3,Math.min(y,start[1])-3,Math.abs(start[0]-x)+6,Math.abs(start[1]-y)+6]}
 canvas.addEventListener('pointerdown',e=>{if(!e.isPrimary||!imageState||$('.cr-canvas',dialog)!==canvas)return;start=pos(e);canvas.setPointerCapture(e.pointerId)})
 canvas.addEventListener('pointermove',e=>{if(e.isPrimary&&start)paintImage(box(e))})
 canvas.addEventListener('pointercancel',()=>{start=null;paintImage()})
 canvas.addEventListener('pointerup',e=>{if(!e.isPrimary||!start)return;const r=box(e);if(r[2]>9&&r[3]>9&&rects.length<64)rects.push(r);start=null;paintImage();invalidateConsent()})
}
function invalidateConsent(){
 if(!dialog||!$('#cr-yes',dialog))return
 $('#cr-yes',dialog).checked=false;$('[data-care="analyse"]',dialog).disabled=true
}
function paintImage(ghost){
 if(!imageState||!dialog)return
 const el=$('.cr-canvas',dialog);if(!el)return
 const ctx=el.getContext('2d')
 ctx.clearRect(0,0,el.width,el.height)
 ctx.drawImage(imageState.base,0,0)
 ctx.fillStyle='#071f17'
 for(const r of imageState.rects)ctx.fillRect(...r)
 if(ghost)ctx.fillRect(...ghost)
 $('[data-care="undo"]',dialog).disabled=!imageState.rects.length
}
function compareScreen(image){
 const width=14,height=29
 const c=document.createElement('canvas')
 c.width=width;c.height=height
 const ctx=c.getContext('2d',{willReadFrequently:true})
 ctx.imageSmoothingQuality='high'
 ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,width,height)
 const a=ctx.getImageData(0,0,width,height).data
 const visible=[]
 const dx=image.width/width,dy=image.height/height
 for(let i=0;i<width*height;i++){
   const x=(i%width)*dx,y=Math.floor(i/width)*dy
   const covered=imageState.rects.some(([rx,ry,w,h])=>rx<x+dx*1.6&&rx+w>x-dx*.6&&ry<y+dy*1.6&&ry+h>y-dy*.6)
   if(!covered)visible.push([i,Math.round(.299*a[4*i]+.587*a[4*i+1]+.114*a[4*i+2])])
 }
 if(visible.length<width*height*.33||image.width/image.height<.37||image.width/image.height>.63)return null
 const scores=new Map()
 for(const [name,sample] of Object.entries(visualTemplates)){
   const pixels=atob(sample)
   let total=0
   for(const [i,p] of visible)total+=(p-pixels.charCodeAt(i))**2
   const slug=name.startsWith('test')?'login':name
   scores.set(slug,Math.min(scores.get(slug)??Infinity,Math.sqrt(total/visible.length)))
 }
 const [[slug,best],[,runner]]=Array.from(scores.entries()).sort((a,b)=>a[1]-b[1])
 return best<10&&runner-best>2.6?slug:null
}
async function analyse(){
 if(!imageState||!$('#cr-yes',dialog)?.checked)return
 const t=++ticket
 const canvas=$('.cr-canvas',dialog)
 const prepared=document.createElement('canvas')
 prepared.width=canvas.width;prepared.height=canvas.height;prepared.getContext('2d').drawImage(canvas,0,0)
 canvas.style.pointerEvents='none'
 for(const el of dialog.querySelectorAll('.cr-safe button, #cr-yes, [data-care="analyse"]'))el.disabled=true
 $('[data-care="analyse"]',dialog).innerHTML=L(28,'loading')+' مقارنة محليّة'
 try{
   await Promise.resolve()
  if(t!==ticket)return
  const found=compareScreen(prepared)
  const name=found==='login'?'التنزيل بعد الدخول':found?stories[found][0]:''
  const summary=found?'بتشبه شاشة «'+name+'». إذا هي نفسها، افتحي الشرح أو خبريني شو المشكلة.':'ما قدرنا نطابق الصورة بثقة. اختاري شاشة من الدليل أو اكتبي عبارة الخطأ بدون أي رقم أو بيانات خاصة.'
  const suggested=found==='login'?line('guide','phone','مركز التثبيت والتحديث'):found?line('how-'+found,'eye','فرجيني كيف · '+name):line('library','eye','شروحات التطبيقين')
  const actions=suggested+line('cancel-image','edit','العودة للكتابة')+line('attach','camera','تجربة لقطة تانية')
  const masked=AI_ENABLED&&AI_IMAGES?prepared.toDataURL('image/jpeg',.8):null
  clearImage()
  state.attempts.add('مراجعة لقطة محليًا')
  flip('نتيجة المقارنة',heading(found?'اقتراح من الدليل':'بحاجة لوصف قصير',summary)+note('ما انبعتت الصورة لأي جهة. المقارنة حسب الشكل وما بتقرأ النص.','shield')+actions+
    (masked?action('cloud-image',I('spark')+' اقتراح إضافي','cr-link'):''),action('cancel-image',I('trash')+' حذف والعودة للمساعدة','cr-mini'),'analysis')
  state.masked=masked
 }catch{
  if(t!==ticket)return
  clearImage();assist();setStatus('تعذّر فحص الصورة بهالمتصفّح. اكتبي المشكلة بدل الصورة.')
 }
}
function cloudInfo(withImage){
 if(!AI_ENABLED||(withImage&&(!AI_IMAGES||!state.masked)))return
 if(!withImage)state.masked=null
 const preview=withImage?'<img class="cr-cloudpic" src="'+E(state.masked)+'" alt="الصورة بعد الإخفاء">':'<input id="cr-cloudtext" autocomplete="off" maxlength="220" aria-label="وصف عام بلا معلومات خاصة" placeholder="مثلًا، تثبيت التطبيق مرفوض">'
 flip('اقتراح إضافي',heading('الذكاء الاصطناعي',withImage?'رح نرسل النسخة الظاهرة بعد الإخفاء لخادم ناتشر كير وOpenAI لتصنيف المشكلة. تأكدي من إخفاء البيانات.':'رح يمرّ وصفك عبر خادم ناتشر كير لضبط النص، ثم كلمات عامة إلى OpenAI للعثور على أقرب جواب من الدليل.')+preview+
  '<label class="cr-consent"><input type="checkbox" id="cr-allow"> راجعت المحتوى وأوافق على إرساله لهالطلب فقط.</label>',
 action('ai-request','إرسال للتصنيف','cr-btn','disabled')+action('cancel-image','إلغاء','cr-mini'),'ai')
}
async function cloudRequest(){
 if(!AI_ENABLED||!$('#cr-allow',dialog)?.checked||abort)return
 const question=$('#cr-cloudtext',dialog)?.value.trim()||''
 if((!question&&!state.masked)||!allowedText(question)){setStatus('اكتبي وصف بلا أرقام أو روابط أو معلومات شخصية.');return}
 const t=++ticket
 abort=new AbortController()
 const controller=abort,timeout=setTimeout(()=>controller.abort(),16000)
 const submit=$('[data-care="ai-request"]',dialog);submit.disabled=true;submit.innerHTML=L(28,'loading')+' عم نراجع الدليل'
 $('#cr-allow',dialog).disabled=true
 try{
   const data={question,consent:true}
   if(AI_IMAGES&&state.masked){data.image=state.masked;data.imageConsent=true}
   const result=await fetch('/api/nc-care',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'content-type':'application/json','x-nc-help':'on-request'},body:JSON.stringify(data),signal:controller.signal})
   if(!result.ok)throw new Error()
   const answer=await result.json()
   if(t!==ticket)return
   const id=topics.indexOf(answer.topic)
   if(id<0||id===16)throw new Error()
   state.masked=null;issue(id);setStatus('اقتراح بالذكاء الاصطناعي من الدليل. تحقّقي من مطابقة الحالة.')
 }catch{
   if(t!==ticket)return
   setStatus('ما قدرنا نحدّد الحالة. جرّبي مجددًا أو تابعي بالمساعد المحلّي.')
   $('#cr-allow',dialog).disabled=false;$('#cr-allow',dialog).checked=false;submit.textContent='إعادة المحاولة'
 }finally{clearTimeout(timeout);if(t===ticket)abort=null}
}
function onSubmit(e){
 if(!e.target.matches('.cr-compose'))return
 e.preventDefault();NC.fx('send');reply($('input',e.target).value)
}
function onChange(e){
 const id=e.target.id
 if(e.target.matches('.cr-drop input')){chooseImage(e.target.files[0]);e.target.value=''}
 if(id==='cr-ticket-ok')$('[data-care="create-ticket"]',dialog).disabled=!e.target.checked
 if(id==='cr-yes')$('[data-care="analyse"]',dialog).disabled=!e.target.checked
 if(id==='cr-allow')$('[data-care="ai-request"]',dialog).disabled=!e.target.checked
}
function onInput(e){
 if(e.target.matches('.cr-compose input'))state.draft=e.target.value
 if(e.target.matches('.cr-write textarea'))validateDraft()
 if(e.target.matches('.cr-library input'))lessonFilter(e.target.value)
 if(e.target.id==='cr-cloudtext'){
    $('#cr-allow',dialog).checked=false;$('[data-care="ai-request"]',dialog).disabled=true
 }
}
function onClick(e){
 fresh()
 const el=e.target.closest('[data-care]')
 if(!el||el.disabled)return
 const cmd=el.dataset.care
 if(cmd==='official'){NC.track('login');return}
 if(cmd.startsWith('issue-'))return issue(Number(cmd.slice(6)))
 if(cmd.startsWith('how-'))return showHow(cmd.slice(4))
 if(cmd.startsWith('step-'))return drawStep(Number(cmd.slice(5)))
 if(cmd.startsWith('case-'))return ticketCard(cases[Number(cmd.slice(5))])
 if(cmd.startsWith('launch-'))return launchModule(cmd.slice(7))
 if(cmd.startsWith('follow-')){
  NC.track('assist')
  const i=Number(cmd.slice(7)),base=fallback.findIndex(r=>r[0]===faq[i][0])
  return base>=0&&faq[i][1]===fallback[base][1]?issue(base):customHelp(i)
 }
 switch(cmd){
  case 'directory':directory();break
  case 'library':lessonLibrary();break
  case 'next-step':drawStep(state.step+1);break
  case 'prev-step':drawStep(state.step-1);break
  case 'reload-story':showHow(state.lesson);break
  case 'walk-issue':whyStuck();break
  case 'read':readStep();break
  case 'magnify':magnify();break
  case 'resume':resume();break
  case 'restart':{const id=state.active;attemptLog.delete(id);previous=null;state=initial();id>=0?issue(id):assist();break}
  case 'review-ticket':reviewTicket();break
  case 'edit-ticket':report(true);break
  case 'create-ticket':submitTicket();break
  case 'cases':ticketList();break
  case 'repeat-ticket':{
   const item=cases.find(x=>x.key===state.caseId)
   if(!item)return ticketList()
   state.requestId=secureId();state.draftTitle=item.label;state.draftTopic=item.kind;state.report=item.body;report(true);break
  }
  case 'remove-ticket':leaveCase();break
  case 'keep-ticket':ticketCard(cases.find(x=>x.key===state.caseId));break
  case 'erase-ticket':{
   const i=cases.findIndex(x=>x.key===state.caseId)
   if(i>=0)cases.splice(i,1)
   state.report='';state.caseId='';ticketList();setStatus('انمسحت النسخة المحليّة.');break
  }
  case 'reset-search':{const input=$('.cr-search input',help);input.value='';renderFAQ();input.focus();break}
  case 'more':expanded=!expanded;renderFAQ();if(!expanded)help.scrollIntoView({block:'start'});break
  case 'access':NC.access();break
  case 'guide':NC.track('install_help');NC.access(state.active===4?'ios':state.active===2?'update':state.active===5?'open':state.active===1?'help':'install');break
  case 'copy-login':copyText(LOGIN);break
  case 'ask':NC.assist();break
  case 'check':NC.diagnose();break
  case 'resolved':resolved();break
  case 'again':again();break
  case 'return-help':assist();break
  case 'new':state=initial();assist();break
  case 'report':report();break
  case 'copy-report':copyText(state.report);break
  case 'download-report':shareReport();break
  case 'voice':voiceInfo();break
  case 'listen':listen();break
  case 'stop':stopVoice();assist();break
  case 'attach':attach();break
  case 'cancel-image':state.masked=null;clearImage();assist();break
  case 'cover-top':case 'cover-bottom':case 'undo':{
   if(!imageState)return
   const {base,rects}=imageState
   if(cmd==='undo')rects.pop();else if(rects.length<64)rects.push([0,cmd==='cover-top'?0:base.height*.75,base.width,base.height*.25])
   invalidateConsent();paintImage();break
  }
  case 'analyse':analyse();break
  case 'cloud':cloudInfo(false);break
  case 'cloud-image':cloudInfo(true);break
  case 'ai-request':cloudRequest();break
  case 'close':dialog.close();break
 }
}
NC.showHow=showHow
NC.access=mode=>{fresh();NC.track('access');return access(mode)}
NC.assist=q=>{fresh();NC.track('assist');assist(q)}
NC.diagnose=()=>{fresh();diagnostics()}
initPanel()
})()
