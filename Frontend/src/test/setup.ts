import { configure } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

// Pages poll the backend; when all test files run in parallel the machine is busy, so give
// findBy*/waitFor more time than the 1 s default before failing.
configure({ asyncUtilTimeout: 5000 });
