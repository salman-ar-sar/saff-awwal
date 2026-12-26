import { configure } from '@testing-library/react-native';

/** GitHub's test machines are many times slower than a laptop. This is only how long to wait, never what to accept. */
configure({ asyncUtilTimeout: 10_000 });
