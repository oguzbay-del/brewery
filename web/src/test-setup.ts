import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// The first test of a file also loads the lazy route. On a busy machine this takes more than the
// default 1 s, so `findBy*` and `waitFor` wait longer. The assertions do not change.
configure({ asyncUtilTimeout: 4000 });
