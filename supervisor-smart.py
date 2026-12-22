"""Recognize the supervisor's phone-first screen and locate its explicit password option."""
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

def target(xml):
    if not xml.lstrip().startswith('<?xml'):
        return None
    try:
        root = ET.fromstring(xml)
    except ET.ParseError:
        return None
    if root.tag != 'hierarchy':
        return None
    nodes = list(root.iter('node'))
    def labelled(n, label):
        return label in (n.get('content-desc'), n.get('text'), n.get('hint'))
    if any('تطبيق المسوّقات' in (n.get('content-desc','') + n.get('text','')) for n in nodes):
        return None
    own = [n for n in nodes if n.get('package') == 'net.naturecare.supervisor']
    if not any(labelled(n,'تطبيق مشرفات الفرق') for n in own):
        return None
    if not any(n.get('class') == 'android.widget.EditText' and labelled(n,'رقم الموبايل') for n in own):
        return None
    actions = [n for n in own if n.get('clickable') == 'true' and n.get('enabled') == 'true']
    if not any(labelled(n,'متابعة') for n in actions):
        return None
    links = [n for n in actions if labelled(n,'عندي كلمة مرور')]
    if len(links) != 1:
        return None
    bounds = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', links[0].get('bounds',''))
    if not bounds:
        return None
    x,y,r,b = map(int,bounds.groups())
    if x < r and y < b:
        return ((x+r)//2,(y+b)//2)
    return None

if __name__ == '__main__':
    coords = target(Path(sys.argv[1]).read_text())
    if coords:
        print(*coords)
