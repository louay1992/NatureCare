"""The screen as uiautomator writes it, read back over adb."""
import xml.etree.ElementTree as ET


def parse_hierarchy(xml):
    """The root of a whole hierarchy, or None when the dump failed or came back cut short (a busy emulator, after a
    fling: run 50992011160 ended on half a node), so the caller takes another one instead of reading half a screen."""
    if not (xml or "").strip().startswith("<?xml"):
        return None
    try:
        return ET.fromstring(xml.encode())
    except ET.ParseError:
        return None
