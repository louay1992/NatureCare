// The parts of the leaf design (the captain app, approved by the owner on 29 December 2026): docs/design/captain-redesign on the branch
// claude/captain-redesign holds the approved pictures and the rules. Read the head of each file for what it is for.
export { LEAF, PANEL, NOTE, SHEET, PAPER, FIELD, leaf, isBig, gutter, type LeafSize } from "./shape";
export { SPRING, spring, springOf, type SpringName } from "./spring";
export { POUNDS, QUIET, amountParts, sizeWithin, widthOf } from "./figures";
export { alpha, float, glow, lift, mix, toneOf, useLeaf, type LeafColors, type LeafTone } from "./colors";
export { L, LeafIcon, quietAmounts, useLetters, type LeafWeight } from "./text";
export { Lit, Squeeze, useSqueeze } from "./press";
export { Bill, BillTotal, Chip, Count, Facts, Ground, IconTile, Keys, Note, Progress, RoundButton, Row, Rows, Section, StateWord, useOnGround, type Fact, type Key, type RowProps, type Segment as LeafSegment } from "./Rows";
export { Segments, Strip } from "./Tabs";
export { GroundToneProvider, LeafGround, groundOf, useDew, useGroundTone, type Dew, type GroundTone, type LeafArt } from "./Ground";
export { DayFlower, PaleFlower } from "./Flower";
export { DewButton, LeafButton, Waiting, type ButtonKind, type ButtonSize, type LeafButtonProps } from "./Button";
export { BAR_ROOM, BarMelt, LeafBar, type BarStyle, type BarTab } from "./Bar";
export { LeafPage, LeafScreen, PageFoot, PageHead, PageList, PageScroll, PageTool, PaperPage, TitlePair, useGutter, usePageEnds, usePageList, usePageRoom, type HeadProps, type PageRefresh } from "./Page";
export { litLeaves } from "./bar";
export { PageFrameProvider, useKeptPlace, usePageFrame, type Frame, type Kept } from "./frame";
export { PageStack, usePageMove } from "./Stack";
export { PullDown, type PullProps } from "./Pull";
export { LeafToast, NetStrip, type News } from "./News";
export { OnLeafProvider, useOnLeaf } from "./onLeaf";
export { BagLeaf, LeafCard, Name, NumberPad, OrderRow, Stub, type NameParts, type NumberTone, type OrderLine, type OrderRowProps } from "./Numbers";
export { Mark, type MarkKind } from "./Marks";
export { CodeField, Field, Quantity, SearchField, type FieldProps } from "./Field";
export { HoldButton } from "./Hold";
export { Amount } from "./Amount";
export { Beside, GoodsBits, GoodsBlock, GoodsCount, GoodsDivide, GoodsKind, GoodsLegend, GoodsMove, GoodsRow, GoodsStrip, LeafSay, Road, Happenings, onFill, unbroken, useKindWidth, type GoodsBit, type GoodsBlockProps, type GoodsPart, type GoodsRowProps, type GoodsTone, type Happened, type RoadEnd } from "./Goods";
