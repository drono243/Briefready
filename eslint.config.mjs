export default [
  {
    ignores: ['dist/**', 'node_modules/**'],
  },
  {
    files: ['public/**/*.js', 'scripts/**/*.mjs', '*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
    },
    rules: {
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-properties': [
        'error',
        {
          property: 'innerHTML',
          message: 'Do not assign innerHTML; render text through React.',
        },
        {
          property: 'outerHTML',
          message: 'Do not assign outerHTML; render text through React.',
        },
        {
          object: 'document',
          property: 'write',
          message: 'document.write is forbidden.',
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXAttribute[name.name="dangerouslySetInnerHTML"]',
          message: 'dangerouslySetInnerHTML is forbidden.',
        },
        {
          selector: 'MemberExpression[property.name="dangerouslySetInnerHTML"]',
          message: 'dangerouslySetInnerHTML is forbidden.',
        },
      ],
    },
  },
];

