// Whether a part stands on the green leaf (then it is dew and white words) or on paper.
import { createContext, useContext } from "react";

const OnLeaf = createContext(false);
export const OnLeafProvider = OnLeaf.Provider;
export const useOnLeaf = () => useContext(OnLeaf);
