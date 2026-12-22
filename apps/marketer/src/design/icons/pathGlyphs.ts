// Lucide icons drawn by the hero stage whose drawing uses a shape other than a path (a rect, a circle, a line, a
// polyline), rebuilt from lucide's own data with every shape turned into its path (svgPath.ts in the kit). They look
// exactly like lucide's: the same component draws them (createLucideIcon), at the same size, colour and stroke.
//
// Why: each turn of the stage mounts its panel and mark afresh, and on Android a react-native-svg Rect or Circle created
// without its lengths throws (PR #517, 21 December 2026). A Path cannot. Import these names from here, not from
// lucide-react-native, in what the stage draws (StagePanels, TeamOverview, DeliveryMotion); stage-svg-safety.test.ts
// checks it, and that an icon lucide already draws with paths alone is taken from the package.
import { createLucideIcon } from "lucide-react-native";
import { pathOnlyIcon } from "@naturecare/ui/src/svgPath";
import { __iconData as awardData } from "lucide-react-native/icons/award";
import { __iconData as circleXData } from "lucide-react-native/icons/circle-x";
import { __iconData as clipboardListData } from "lucide-react-native/icons/clipboard-list";
import { __iconData as clock3Data } from "lucide-react-native/icons/clock-3";
import { __iconData as giftData } from "lucide-react-native/icons/gift";
import { __iconData as mapPinData } from "lucide-react-native/icons/map-pin";
import { __iconData as motorbikeData } from "lucide-react-native/icons/motorbike";
import { __iconData as packageData } from "lucide-react-native/icons/package";
import { __iconData as percentData } from "lucide-react-native/icons/percent";
import { __iconData as share2Data } from "lucide-react-native/icons/share-2";
import { __iconData as smartphoneData } from "lucide-react-native/icons/smartphone";
import { __iconData as sparklesData } from "lucide-react-native/icons/sparkles";
import { __iconData as tagData } from "lucide-react-native/icons/tag";
import { __iconData as targetData } from "lucide-react-native/icons/target";
import { __iconData as truckData } from "lucide-react-native/icons/truck";
import { __iconData as userCheckData } from "lucide-react-native/icons/user-check";
import { __iconData as usersRoundData } from "lucide-react-native/icons/users-round";

export const Award = createLucideIcon(pathOnlyIcon(awardData));
export const CircleX = createLucideIcon(pathOnlyIcon(circleXData));
export const ClipboardList = createLucideIcon(pathOnlyIcon(clipboardListData));
export const Clock3 = createLucideIcon(pathOnlyIcon(clock3Data));
export const Gift = createLucideIcon(pathOnlyIcon(giftData));
export const MapPin = createLucideIcon(pathOnlyIcon(mapPinData));
export const Motorbike = createLucideIcon(pathOnlyIcon(motorbikeData));
export const Package = createLucideIcon(pathOnlyIcon(packageData));
export const Percent = createLucideIcon(pathOnlyIcon(percentData));
export const Share2 = createLucideIcon(pathOnlyIcon(share2Data));
export const Smartphone = createLucideIcon(pathOnlyIcon(smartphoneData));
export const Sparkles = createLucideIcon(pathOnlyIcon(sparklesData));
export const Tag = createLucideIcon(pathOnlyIcon(tagData));
export const Target = createLucideIcon(pathOnlyIcon(targetData));
export const Truck = createLucideIcon(pathOnlyIcon(truckData));
export const UserCheck = createLucideIcon(pathOnlyIcon(userCheckData));
export const UsersRound = createLucideIcon(pathOnlyIcon(usersRoundData));
