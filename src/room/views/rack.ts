import { RACK } from "../../scene/rack";
import { sectionView } from "./section";
import type { ViewContext } from "./types";

/** The server rack, which has no screen: its section is all in the text panel. */
export const rackView = ({ sections, rack }: ViewContext) =>
  sectionView({ name: "rack", section: sections.rack, target: rack.group, face: rack.front, size: RACK });
