// The pages that are rebuilt in the approved design: each draws its own head with the kit's PaperPage, LeafPage or LeafScreen. The others still
// stand in <OldPage>. The list ends when it holds every page: then it goes, and OldPage with it.

const day: string[] = [];
const money: string[] = [];
const goods: string[] = [];
const shipping: string[] = ["shipping-accounts"];
const rest: string[] = [];
const own = new Set<string>([...day, ...money, ...goods, ...shipping, ...rest]);
/** `part`: a place whose parts are rebuilt one by one. «شحن» in the orders place draws its own head while the delivery list may still not. */
export const drawsItself = (screen: string, part?: string) => own.has(screen) || (screen === "orders" && part === "shipping");
