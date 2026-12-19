import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'go-server/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
