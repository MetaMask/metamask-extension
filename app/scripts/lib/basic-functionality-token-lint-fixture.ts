/* eslint-disable */
// Fixture for shared/lib/basic-functionality-token.lint.test.ts. Every line
// below must be reported by the Basic Functionality restrictions once inline
// directives are ignored, which only that test does.
import {
  getBasicFunctionalityToken,
  type BasicFunctionalityToken,
  type GatedOnBasicFunctionality,
} from '../../../shared/lib/basic-functionality-token';

declare const value: unknown;

const castToToken = value as BasicFunctionalityToken;
const assertedToToken = <BasicFunctionalityToken>value;
const doubleCastToToken = value as unknown as BasicFunctionalityToken;
const castToGatedCallback = value as GatedOnBasicFunctionality<string>;
const importedMinter = getBasicFunctionalityToken;
