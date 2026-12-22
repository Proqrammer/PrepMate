import { createContext, useContext } from 'react';

const NONE = { hasImage: () => false, figuresOf: () => [], open: () => {} };
export const PageViewerContext = createContext(NONE);

/** { hasImage(material, number), figuresOf(material) → numbers, open(material, number) } */
export const usePageViewer = () => useContext(PageViewerContext);
