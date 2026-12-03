import React, { Suspense } from 'react';
import { mmLazy } from '../../../../helpers/utils/mm-lazy';

const Markdown = mmLazy(() => import('./snap-ui-markdown'));

export const SnapUIMarkdown = (props) => (
  <Suspense fallback={null}>
    <Markdown {...props} />
  </Suspense>
);
