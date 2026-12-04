import { createContext } from 'react';
import type { EcologyProposal } from '../types/proposals';

// Scoped to the visualization: previews never enter study responses or AI context.
export const MapPreviewContext = createContext<EcologyProposal | null>(null);
