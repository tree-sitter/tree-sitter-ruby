/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const PREC = {
  COMMENT: -2,
  CURLY_BLOCK: 1,
  DO_BLOCK: -1,

  AND_OR: -2,
  NOT: 5,
  // `arg in pat`, `arg => pat`: below every `arg` operator (`a = b in c` is `(a = b) in c`), above `not`
  MATCH: 6,
  DEFINED: 10,
  ALIAS: 11,
  ASSIGN: 15,
  MODIFIER: 16, // `x if y`, `x rescue y`
  CONDITIONAL: 20,
  RANGE: 25,
  BOOLEAN_OR: 30,
  BOOLEAN_AND: 35,
  RELATIONAL: 40,
  COMPARISON: 45,
  BITWISE_OR: 50,
  BITWISE_AND: 55,
  CALL: 56,
  SHIFT: 60,
  ADDITIVE: 65,
  MULTIPLICATIVE: 70,
  UNARY_MINUS: 75,
  EXPONENTIAL: 80,
  COMPLEMENT: 85,
};

const IDENTIFIER_CHARS = /[^\x00-\x1F\s:;`"'@$#.,|^&<=>+\-*/\\%?!~()\[\]{}]*/;
const LOWER_ALPHA_CHAR = /[^\x00-\x1F\sA-Z0-9:;`"'@$#.,|^&<=>+\-*/\\%?!~()\[\]{}]/;
const ALPHA_CHAR = /[^\x00-\x1F\s0-9:;`"'@$#.,|^&<=>+\-*/\\%?!~()\[\]{}]/;

const ASSIGNMENT_OPERATOR = field('operator', choice('+=', '-=', '*=', '**=', '/=', '||=', '|=', '&&=', '&=', '%=', '>>=', '<<=', '^='));

const commandArgs = $ => alias($.command_argument_list, $.argument_list);
const hashKeySymbols = $ => [$.identifier, $.constant, $.identifier_suffix, $.constant_suffix].map(r => alias(r, $.hash_key_symbol));

const singletonTarget = $ => seq(
  choice(field('object', $._variable), seq('(', field('object', $._arg), ')')),
  choice('.', '::'),
);
const keyword = ($, word) => prec.left(seq(word, optional($.argument_list)));
const keywordCommand = ($, word) => prec.left(seq(word, choice(commandArgs($), $._operand_next)));
const modifier = (body, word, name, rhs) => prec(PREC.MODIFIER, seq(field('body', body), word, field(name, rhs)));
const loop = ($, word) => seq(word, field('condition', $._statement), field('body', $.do));
const ifChain = ($, word, ...end) => seq(
  word,
  field('condition', $._statement),
  choice($._terminator, field('consequence', $.then)),
  field('alternative', optional(choice($.else, $.elsif))),
  ...end,
);
const assign = (left, operator, right) => prec.right(PREC.ASSIGN, seq(field('left', left), operator, field('right', right)));
const constantPatterns = ($, body) => [
  seq(field('class', $._pattern_constant), token.immediate('['), body, ']'),
  seq(field('class', $._pattern_constant), token.immediate('('), body, ')'),
];
const namedParameter = ($, sigil) => seq(sigil, field('name', optional($.identifier)));
const delimited = ($, start, open, close = open) =>
  seq(alias(start, open), optional($._literal_contents), alias($._string_end, close));
const percentArray = ($, start, open, item) => seq(
  alias(start, open),
  optional(/\s+/),
  sep(alias($._literal_contents, item), /\s+/),
  optional(/\s+/),
  alias($._string_end, ')'),
);
const unary = ($, operand, minuses) => {
  const op = (fn, precedence, operator) => fn(precedence, seq(field('operator', operator), field('operand', operand)));
  return choice(
    op(prec, PREC.DEFINED, 'defined?'),
    op(prec.right, PREC.NOT, 'not'),
    op(prec.right, PREC.UNARY_MINUS, choice(...minuses.map(m => alias(m, '-')), '+', alias($._unary_plus, '+'))),
    op(prec.right, PREC.COMPLEMENT, choice('!', '~')),
  );
};

module.exports = grammar({
  name: 'ruby',
  inline: $ => [$._arg_rhs, $._command_rhs, $._call_operator],
  externals: $ => [
    $._line_break,
    $._no_line_break,

    // Delimited literals
    $.simple_symbol,
    $._string_start,
    $._symbol_start,
    $._subshell_start,
    $._regex_start,
    $._string_array_start,
    $._symbol_array_start,
    $._heredoc_body_start,
    $.string_content,
    $.heredoc_content,
    $._string_end,
    $.heredoc_end,
    $.heredoc_beginning,

    // Tokens that require lookahead
    '/',
    $._block_ampersand,
    $._splat_star,
    $._unary_minus,
    $._unary_minus_num,
    $._unary_plus,
    $._binary_minus,
    $._binary_star,
    $._singleton_class_left_angle_left_langle,
    $.hash_key_symbol,
    $._identifier_suffix,
    $._constant_suffix,
    $._hash_splat_star_star,
    $._binary_star_star,
    $._element_reference_bracket,
    $._short_interpolation,
    $._lambda_brace,

    // Lexed by the scanner so that it stops at included range boundaries (ERB tags)
    $.comment,
    // Never produced by the scanner; tells it that `__END__` was seen
    $.uninterpreted,
    // Never produced by the scanner; tells it that Ruby reads an operand next, not a binary operator
    $._operand_next,
    // Zero-width, emitted before a name to record local variables: `x +1` is `x + 1` once `x` is one
    $._local_variables,
    // Zero-width, before a parameter name, which declares a local variable: valid where one follows, and cheaper for
    // the parser than the `_local_variables` extra
    $._parameter_start,
    // Zero-width, right after a block or lambda opens (saves the local variables) and right after a scope closes
    // (restores them)
    $._scope_start,
    $._scope_end,
    // Zero-width, before the `=` of an endless method, whose scope then ends with the line
    $._endless_method,
  ],

  extras: $ => [
    $.comment,
    $._local_variables,
    $.heredoc_body,
    /\s/,
    /\\\r?\n/,
  ],

  word: $ => $.identifier,

  supertypes: $ => [
    $._statement,
    $._arg,
    $._method_name,
    $._expression,
    $._variable,
    $._primary,
    $._simple_numeric,
    $._lhs,
    $._nonlocal_variable,
    $._pattern_top_expr_body,
    $._pattern_expr,
    $._pattern_expr_basic,
    $._pattern_primitive,
    $._pattern_constant,
  ],

  rules: {
    program: $ => seq(
      optional($._statements),
      optional(seq(/__END__/, $.uninterpreted)),
    ),

    uninterpreted: _ => /(.|\s)*/,

    block_body: $ => $._statements,

    _statements: $ => choice(
      seq(
        repeat1(choice(
          seq($._statement, $._terminator),
          $.empty_statement,
        )),
        optional($._statement),
      ),
      $._statement,
    ),

    begin_block: $ => seq('BEGIN', '{', optional($._statements), '}'),
    end_block: $ => seq('END', '{', optional($._statements), '}'),

    _statement: $ => choice(
      $.undef,
      $.alias,
      $.if_modifier,
      $.unless_modifier,
      $.while_modifier,
      $.until_modifier,
      $.rescue_modifier,
      $.begin_block,
      $.end_block,
      $._expression,
    ),

    method: $ => seq('def', $._method_rest),

    singleton_method: $ => seq('def', singletonTarget($), $._method_rest),

    _method_rest: $ => seq(
      field('name', $._method_name),
      choice(
        seq(
          field('parameters', alias($.parameters, $.method_parameters)),
          optional($._terminator),
          optional(field('body', $.body_statement)),
          'end',
          optional($._scope_end),
        ),
        seq(
          optional(
            field('parameters', alias($.bare_parameters, $.method_parameters)),
          ),
          $._terminator,
          optional(field('body', $.body_statement)),
          'end',
          optional($._scope_end),
        ),
      ),
    ),

    // An endless method is an `_arg`, not a `_primary`: nothing follows it as a receiver (`def f = x .y` calls `y`
    // on `x`), and its body then shares the parser states of the `_arg` around it
    _endless_def: $ => seq('def', $._endless_def_rest),
    _endless_singleton_def: $ => seq('def', singletonTarget($), $._endless_def_rest),
    _endless_def_rest: $ => seq(
      field('name', $._method_name),
      optional(field('parameters', alias($.parameters, $.method_parameters))),
      $._body_expr,
    ),

    rescue_modifier_arg: $ => modifier($._arg, 'rescue', 'handler', $._arg),
    rescue_modifier_expression: $ => modifier($._expression, 'rescue', 'handler', $._arg),

    // Above MATCH: `def f = x in pat` matches the whole def, as in Ruby.
    _body_expr: $ => prec(PREC.MATCH + 1,
      seq(
        $._endless_eq,
        field('body', $._arg_rhs),
      ),
    ),

    // A rule of its own, so that the body after it is one set of parser states, not one with `_endless_method` and
    // one without
    _endless_eq: $ => seq(optional($._endless_method), '='),

    // `def foo = bar baz`: like parse.y's `endless_command`, a command body is only
    // allowed where a command is, so these live in `_expression`, not `_primary`.
    command_method: $ => seq('def', $._command_method_rest),

    command_singleton_method: $ => seq('def', singletonTarget($), $._command_method_rest),

    _command_method_rest: $ => prec(1, seq(
      field('name', $._method_name),
      optional(field('parameters', alias($.parameters, $.method_parameters))),
      $._endless_eq,
      field('body', $._command_rhs),
    )),


    parameters: $ => seq(
      '(',
      commaSep($._formal_parameter),
      ')',
    ),

    bare_parameters: $ => seq(
      $._simple_formal_parameter,
      repeat(seq(',', $._formal_parameter)),
    ),

    block_parameters: $ => seq(
      '|',
      seq(commaSep($._formal_parameter), optional(',')),
      optional(seq(';', sep1(seq(optional($._parameter_start), field('locals', $.identifier)), ','))), // Block shadow args e.g. {|; a, b| ...}
      '|',
    ),

    _formal_parameter: $ => choice(
      $._simple_formal_parameter,
      alias($.parameters, $.destructured_parameter),
    ),

    _simple_formal_parameter: $ => seq(optional($._parameter_start), choice(
      $.identifier,
      $.splat_parameter,
      $.hash_splat_parameter,
      $.hash_splat_nil,
      $.forward_parameter,
      $.block_parameter,
      $.keyword_parameter,
      $.optional_parameter,
    )),

    forward_parameter: _ => '...',

    splat_parameter: $ => prec.right(-2, seq(
      '*',
      field('name', optional($.identifier)),
    )),
    hash_splat_parameter: $ => namedParameter($, '**'),
    hash_splat_nil: _ => seq('**', 'nil'),
    block_parameter: $ => namedParameter($, '&'),
    keyword_parameter: $ => prec.right(PREC.BITWISE_OR + 1, seq(
      field('name', $.identifier),
      token.immediate(':'),
      field('value', optional($._arg)),
    )),
    optional_parameter: $ => prec(PREC.BITWISE_OR + 1, seq(
      field('name', $.identifier),
      '=',
      field('value', $._arg),
    )),

    class: $ => seq(
      'class',
      field('name', choice($.constant, $.scope_resolution)),
      choice(
        seq(field('superclass', $.superclass), $._terminator),
        optional($._terminator),
      ),
      optional(field('body', $.body_statement)),
      'end',
      optional($._scope_end),
    ),

    superclass: $ => seq('<', $._expression),

    singleton_class: $ => seq(
      'class',
      alias($._singleton_class_left_angle_left_langle, '<<'),
      field('value', $._arg),
      $._terminator,
      optional(field('body', $.body_statement)),
      'end',
      optional($._scope_end),
    ),

    module: $ => seq(
      'module',
      field('name', choice($.constant, $.scope_resolution)),
      optional($._terminator),
      optional(field('body', $.body_statement)),
      'end',
      optional($._scope_end),
    ),

    // '_operand_next' never matches: `return %=a=` and `next / a/` take an argument, as in Ruby
    return_command: $ => keywordCommand($, 'return'),
    yield_command: $ => prec.left(seq('yield', commandArgs($))),
    break_command: $ => keywordCommand($, 'break'),
    next_command: $ => keywordCommand($, 'next'),
    return: _ => prec.left('return'),
    yield: $ => keyword($, 'yield'),
    break: $ => keyword($, 'break'),
    next: $ => keyword($, 'next'),
    redo: $ => keyword($, 'redo'),
    retry: $ => keyword($, 'retry'),

    if_modifier: $ => modifier($._statement, 'if', 'condition', $._expression),
    unless_modifier: $ => modifier($._statement, 'unless', 'condition', $._expression),
    while_modifier: $ => modifier($._statement, 'while', 'condition', $._expression),
    until_modifier: $ => modifier($._statement, 'until', 'condition', $._expression),
    rescue_modifier: $ => modifier($._statement, 'rescue', 'handler', $._expression),

    while: $ => loop($, 'while'),
    until: $ => loop($, 'until'),

    for: $ => seq(
      'for',
      field('pattern', choice($._lhs, $.left_assignment_list)),
      field('value', $.in),
      field('body', $.do),
    ),

    in: $ => seq('in', $._arg),
    do: $ => seq(
      choice('do', $._terminator),
      optional($._statements),
      'end',
    ),

    case: $ => seq(
      'case',
      optional(seq(optional($._line_break), field('value', $._statement))),
      optional($._terminator),
      repeat($.when),
      optional($.else),
      'end',
    ),

    case_match: $ => seq(
      'case',
      seq(optional($._line_break), field('value', $._statement)),
      optional($._terminator),
      repeat1(field('clauses', $.in_clause)),
      optional(field('else', $.else)),
      'end',
    ),

    when: $ => seq(
      'when',
      commaSep1(field('pattern', $.pattern)),
      choice($._terminator, field('body', $.then)),
    ),

    in_clause: $ => seq(
      'in',
      field('pattern', $._pattern_top_expr_body),
      field('guard', optional($._guard)),
      choice($._terminator, field('body', $.then)),
    ),

    pattern: $ => choice($._arg, $.splat_argument),

    _guard: $ => choice(
      $.if_guard,
      $.unless_guard,
    ),

    if_guard: $ => seq('if', field('condition', $._expression)),
    unless_guard: $ => seq('unless', field('condition', $._expression)),

    _pattern_top_expr_body: $ => prec(-1, choice(
      $._pattern_expr,
      alias($._array_pattern_n, $.array_pattern),
      alias($._find_pattern_body, $.find_pattern),
      alias($._hash_pattern_body, $.hash_pattern),
    )),

    _array_pattern_n: $ => prec.right(choice(
      seq($._pattern_expr, alias(',', $.splat_parameter)),
      seq($._pattern_expr, ',', choice($._pattern_expr, $._array_pattern_n)),
      seq($.splat_parameter, repeat(seq(',', $._pattern_expr))),
    )),

    _pattern_expr: $ => choice(
      $.as_pattern,
      $._pattern_expr_alt,
    ),

    as_pattern: $ => seq(field('value', $._pattern_expr), '=>', field('name', $.identifier)),

    _pattern_expr_alt: $ => choice(
      $.alternative_pattern,
      $._pattern_expr_basic,
    ),

    alternative_pattern: $ => seq(field('alternatives', $._pattern_expr_basic), repeat1(seq('|', field('alternatives', $._pattern_expr_basic)))),

    _array_pattern_body: $ => choice(
      $._pattern_expr,
      $._array_pattern_n,
    ),

    array_pattern: $ => prec.right(-1, choice(
      seq('[', optional($._array_pattern_body), ']'),
      ...constantPatterns($, optional($._array_pattern_body)),
    )),

    _find_pattern_body: $ => seq($.splat_parameter, repeat1(seq(',', $._pattern_expr)), ',', $.splat_parameter),
    find_pattern: $ => choice(
      seq('[', $._find_pattern_body, ']'),
      ...constantPatterns($, $._find_pattern_body),
    ),

    _hash_pattern_body: $ => prec.right(choice(
      seq(commaSep1($.keyword_pattern), optional(',')),
      seq(commaSep1($.keyword_pattern), ',', $._hash_pattern_any_rest),
      $._hash_pattern_any_rest,
    )),

    keyword_pattern: $ => prec.right(-1, seq(
      field('key',
        choice(...hashKeySymbols($), $.string),
      ),
      token.immediate(':'),
      optional(field('value', $._pattern_expr)),
    )),

    _hash_pattern_any_rest: $ => choice($.hash_splat_parameter, $.hash_splat_nil),

    hash_pattern: $ => prec.right(-1, choice(
      seq('{', optional($._hash_pattern_body), '}'),
      ...constantPatterns($, $._hash_pattern_body),
    )),

    _pattern_expr_basic: $ => prec.right(-1, choice(
      $._pattern_value,
      $.identifier,
      $.array_pattern,
      $.find_pattern,
      $.hash_pattern,
      $.parenthesized_pattern,
    )),

    parenthesized_pattern: $ => seq('(', $._pattern_expr, ')'),

    _pattern_value: $ => prec.right(-1, choice(
      $._pattern_primitive,
      alias($._pattern_range, $.range),
      $.variable_reference_pattern,
      $.expression_reference_pattern,
      $._pattern_constant,
    )),

    _pattern_range: $ => {
      const begin = field('begin', $._pattern_primitive);
      const end = field('end', $._pattern_primitive);
      const operator = field('operator', choice('..', '...'));
      return choice(
        seq(begin, operator, end),
        seq(operator, end),
        seq(begin, operator),
      );
    },

    _pattern_primitive: $ => choice(
      $._pattern_literal,
      $._pattern_lambda,
    ),

    _pattern_lambda: $ => prec.right(-1, $.lambda),

    _pattern_literal: $ => prec.right(-1, choice(
      $._literal,
      $.string,
      $.subshell,
      $.heredoc_beginning,
      $.regex,
      $.string_array,
      $.symbol_array,
      $._keyword_variable,
    )),

    _keyword_variable: $ => prec.right(-1, choice(
      $.nil,
      $.self,
      $.true,
      $.false,
      $.line,
      $.file,
      $.encoding,
    )),

    line: _ => '__LINE__',
    file: _ => '__FILE__',
    encoding: _ => '__ENCODING__',

    variable_reference_pattern: $ => seq('^', field('name', choice($.identifier, $._nonlocal_variable))),

    expression_reference_pattern: $ => seq('^', '(', field('value', $._expression), ')'),

    _pattern_constant: $ => prec.right(-1, choice(
      $.constant,
      alias($._pattern_constant_resolution, $.scope_resolution),
    )),

    _pattern_constant_resolution: $ => seq(
      optional(field('scope', $._pattern_constant)),
      '::',
      field('name', $.constant),
    ),

    if: $ => ifChain($, 'if', 'end'),
    unless: $ => ifChain($, 'unless', 'end'),
    elsif: $ => ifChain($, 'elsif'),

    else: $ => seq(
      'else',
      optional($._terminator),
      optional($._statements),
    ),

    then: $ => choice(
      seq(
        $._terminator,
        $._statements,
      ),
      seq(
        optional($._terminator),
        'then',
        optional($._statements),
      ),
    ),

    begin: $ => seq('begin', optional($._terminator), optional($._body_statement), 'end'),

    ensure: $ => seq('ensure', optional($._statements)),

    rescue: $ => seq(
      'rescue',
      field('exceptions', optional($.exceptions)),
      field('variable', optional($.exception_variable)),
      choice(
        $._terminator,
        field('body', $.then),
      ),
    ),

    exceptions: $ => commaSep1(choice($._arg, $.splat_argument)),

    exception_variable: $ => seq('=>', optional($._parameter_start), $._lhs),

    body_statement: $ => $._body_statement,

    _body_statement: $ => choice(
      seq($._statements, repeat(choice($.rescue, $.else, $.ensure))),
      seq(optional($._statements), repeat1(choice($.rescue, $.else, $.ensure))),
    ),

    // Method calls without parentheses (aka "command calls") are only allowed
    // in certain positions, like the top-level of a statement, the condition
    // of a postfix control-flow operator like `if`, or as the value of a
    // control-flow statement like `return`. In many other places, they're not
    // allowed.
    //
    // Because of this distinction, a lot of rules have two variants: the
    // normal variant, which can appear anywhere that an expression is valid,
    // and the "command" varaint, which is only valid in a more limited set of
    // positions, because it can contain "command calls".
    //
    // The `_expression` rule can appear in relatively few places, but can
    // contain command calls. The `_arg` rule can appear in many more places,
    // but cannot contain command calls (unless they are wrapped in parens).
    // This naming convention is based on Ruby's standard grammar.
    _expression: $ => choice(
      alias($.command_binary, $.binary),
      alias($.command_unary, $.unary),
      alias($.command_assignment, $.assignment),
      alias($.command_operator_assignment, $.operator_assignment),
      alias($.command_call, $.call),
      alias($.command_call_with_block, $.call),
      prec.left(alias($._chained_command_call, $.call)),
      alias($._chained_paren_call, $.call),
      alias($.return_command, $.return),
      alias($.yield_command, $.yield),
      alias($.break_command, $.break),
      alias($.next_command, $.next),
      alias($.command_method, $.method),
      alias($.command_singleton_method, $.singleton_method),
      $.match_pattern,
      $.test_pattern,
      $._arg,
    ),

    match_pattern: $ => prec(PREC.MATCH, seq(field('value', $._arg), '=>', field('pattern', $._pattern_top_expr_body))),

    test_pattern: $ => prec(PREC.MATCH, seq(field('value', $._arg), 'in', field('pattern', $._pattern_top_expr_body))),

    _arg: $ => choice(
      alias($._unary_minus_pow, $.unary),
      alias($._endless_def, $.method),
      alias($._endless_singleton_def, $.singleton_method),
      $._primary,
      $.assignment,
      $.operator_assignment,
      $.conditional,
      $.range,
      $.binary,
      $.unary,
    ),

    _unary_minus_pow: $ => seq(field('operator', alias($._unary_minus_num, '-')), field('operand', alias($._pow, $.binary))),
    _pow: $ => prec.right(PREC.EXPONENTIAL, seq(field('left', $._simple_numeric), field('operator', alias($._binary_star_star, '**')), field('right', $._arg))),

    _primary: $ => choice(
      $.parenthesized_statements,
      $._lhs,
      alias($._function_identifier_call, $.call),
      $.call,
      $.array,
      $.string_array,
      $.symbol_array,
      $.hash,
      $.subshell,
      $._literal,
      $.string,
      $.character,
      $.chained_string,
      $.regex,
      $.lambda,
      $.method,
      $.singleton_method,
      $.class,
      $.singleton_class,
      $.module,
      $.begin,
      $.while,
      $.until,
      $.if,
      $.unless,
      $.for,
      $.case,
      $.case_match,
      $.return,
      $.yield,
      $.break,
      $.next,
      $.redo,
      $.retry,
      alias($.parenthesized_unary, $.unary),
      $.heredoc_beginning,
    ),

    parenthesized_statements: $ => seq('(', optional($._statements), ')'),

    element_reference: $ => prec.left(1, seq(
      field('object', $._primary),
      alias($._element_reference_bracket, '['),
      optional($._argument_list_with_trailing_comma),
      ']',
      optional(field('block', choice($.block, $.do_block))),
    )),

    scope_resolution: $ => prec.left(PREC.CALL + 1, seq(
      choice(
        '::',
        seq(field('scope', $._primary), token.immediate('::')),
      ),
      field('name', $.constant),
    )),

    _call_operator: _ => choice('.', '&.', token.immediate('::')),
    _call: $ => prec.left(PREC.CALL, seq(
      field('receiver', $._primary),
      field('operator', $._call_operator),
      field('method', choice($.identifier, $.operator, $.constant, $._function_identifier)),
    )),

    command_call: $ => seq(
      choice(
        $._call,
        $._chained_command_call,
        field('method', choice(
          $._operation,
          $._function_identifier,
        )),
      ),
      field('arguments', commandArgs($)),
    ),

    command_call_with_block: $ => {
      const receiver = choice(
        $._call,
        field('method', choice($._operation, $._function_identifier)),
      );
      const args = field('arguments', commandArgs($));
      const block = field('block', $.block);
      const doBlock = field('block', $.do_block);
      return choice(
        seq(receiver, prec(PREC.CURLY_BLOCK, seq(args, block))),
        seq(receiver, prec(PREC.DO_BLOCK, seq(args, doBlock))),
      );
    },

    // `a b do end.c` and, as in Ruby's block_call, `a b do end.c(1).d`
    _chained_command_call: $ => seq(
      field('receiver', choice(
        alias($.command_call_with_block, $.call),
        alias($._chained_command_call, $.call),
        alias($._chained_paren_call, $.call),
      )),
      field('operator', $._call_operator),
      field('method', choice($.identifier, $._function_identifier, $.operator, $.constant)),
    ),
    // Not followed by command arguments, which only follow `a b do end.c`
    _chained_paren_call: $ => seq($._chained_command_call, field('arguments', $.argument_list)),

    call: $ => {
      const receiver = choice(
        $._call,
        field('method', choice(
          $._operation, $._function_identifier,
        )),
      );

      const args = field('arguments', $.argument_list);
      const receiverArguments =
        seq(
          choice(
            receiver,
            prec.left(PREC.CALL, seq(
              field('receiver', $._primary),
              field('operator', $._call_operator),
            )),
          ),
          args,
        );

      const block = field('block', $.block);
      const doBlock = field('block', $.do_block);
      const withBlock = rule => [
        prec(PREC.CURLY_BLOCK, seq(rule, block)),
        prec(PREC.DO_BLOCK, seq(rule, doBlock)),
      ];
      return choice(receiverArguments, ...withBlock(receiverArguments), ...withBlock(receiver));
    },

    command_argument_list: $ => prec.right(commaSep1($._argument)),

    argument_list: $ => prec.right(seq(
      token.immediate('('),
      optional($._argument_list_with_trailing_comma),
      ')',
    )),

    _argument_list_with_trailing_comma: $ => prec.right(seq(
      commaSep1($._argument),
      optional(','),
    )),

    _argument: $ => prec.left(choice(
      $._expression,
      $.splat_argument,
      $.hash_splat_argument,
      $.forward_argument,
      $.block_argument,
      $.pair,
    )),

    forward_argument: _ => '...',
    splat_argument: $ => prec.right(seq(alias($._splat_star, '*'), optional($._arg))),
    hash_splat_argument: $ => prec.right(seq(alias($._hash_splat_star_star, '**'), optional($._arg))),
    block_argument: $ => prec.right(seq(alias($._block_ampersand, '&'), optional($._arg))),

    do_block: $ => seq('do', optional($._scope_start), $._do_block_rest),

    // Without `_scope_start` in a lambda, whose `->` already opened the scope
    _do_block_rest: $ => seq(
      optional($._terminator),
      optional(seq(
        field('parameters', $.block_parameters),
        optional($._terminator),
      )),
      optional(field('body', $.body_statement)),
      'end',
      optional($._scope_end),
    ),

    block: $ => prec(PREC.CURLY_BLOCK, seq(
      $._block_open,
      optional($._scope_start),
      field('parameters', optional($.block_parameters)),
      optional(field('body', $.block_body)),
      '}',
      optional($._scope_end),
    )),

    // `foo {`, `x.y {`: reducing the brace on its own forces the block-or-hash choice right away,
    // and the precedence picks the block, as Ruby does
    _block_open: _ => prec(PREC.CURLY_BLOCK, '{'),

    _arg_rhs: $ => choice($._arg, alias($.rescue_modifier_arg, $.rescue_modifier)),
    _command_rhs: $ => choice($._expression, alias($.rescue_modifier_expression, $.rescue_modifier)),
    assignment: $ => assign(
      choice($._lhs, $.left_assignment_list),
      '=',
      choice($._arg_rhs, $.splat_argument, $.right_assignment_list),
    ),
    command_assignment: $ => assign(choice($._lhs, $.left_assignment_list), '=', $._command_rhs),
    operator_assignment: $ => assign($._lhs, ASSIGNMENT_OPERATOR, $._arg_rhs),
    command_operator_assignment: $ => assign($._lhs, ASSIGNMENT_OPERATOR, $._command_rhs),

    conditional: $ => prec.right(PREC.CONDITIONAL, seq(
      field('condition', $._arg),
      '?',
      field('consequence', $._arg),
      ':',
      field('alternative', $._arg),
    )),

    range: $ => {
      const begin = field('begin', $._arg);
      const end = field('end', $._arg);
      const operator = field('operator', choice('..', '...'));
      return prec.right(PREC.RANGE, choice(
        seq(begin, operator, end),
        seq(operator, end),
        // '_no_line_break' never matches; it tells the scanner that the end may follow on the next line
        seq(begin, operator, optional($._no_line_break)),
      ));
    },

    binary: $ => {
      const operators = [
        [prec.left, PREC.AND_OR, 'and'],
        [prec.left, PREC.AND_OR, 'or'],
        [prec.left, PREC.BOOLEAN_OR, '||'],
        [prec.left, PREC.BOOLEAN_AND, '&&'],
        [prec.left, PREC.SHIFT, choice('<<', '>>')],
        [prec.left, PREC.COMPARISON, choice('<', '<=', '>', '>=')],
        [prec.left, PREC.BITWISE_AND, '&'],
        [prec.left, PREC.BITWISE_OR, choice('^', '|')],
        [prec.left, PREC.ADDITIVE, choice('+', alias($._binary_minus, '-'))],
        [prec.left, PREC.MULTIPLICATIVE, choice('/', '%', alias($._binary_star, '*'))],
        [prec.right, PREC.RELATIONAL, choice('==', '!=', '===', '<=>', '=~', '!~')],
        [prec.right, PREC.EXPONENTIAL, alias($._binary_star_star, '**')],
      ];

      // @ts-ignore: TypeScript reads each row as a union, not as a [prec, number, rule] tuple
      return choice(...operators.map(([fn, precedence, operator]) => fn(precedence, seq(
        field('left', $._arg),
        // @ts-ignore: same
        field('operator', operator),
        field('right', $._arg),
      ))));
    },

    command_binary: $ => prec.left(seq(
      field('left', $._expression),
      field('operator', choice('or', 'and')),
      field('right', $._expression),
    )),

    unary: $ => unary($, $._arg, [$._unary_minus, $._binary_minus]),
    command_unary: $ => unary($, $._expression, [$._unary_minus]),

    parenthesized_unary: $ => prec(PREC.CALL, seq(
      field('operator', choice('defined?', 'not')),
      field('operand', $.parenthesized_statements),
    )),

    unary_literal: $ => prec.right(PREC.UNARY_MINUS, seq(
      field('operator', choice(alias($._unary_minus_num, '-'), alias($._unary_plus, '+'))),
      field('operand', $._simple_numeric),
    )),

    _literal: $ => choice(
      $.simple_symbol,
      $.delimited_symbol,
      $._numeric,
    ),

    _numeric: $ => choice(
      $._simple_numeric,
      alias($.unary_literal, $.unary),
    ),

    _simple_numeric: $ =>
      choice(
        $.integer,
        $.float,
        $.complex,
        $.rational,
      ),

    right_assignment_list: $ => prec(-1, commaSep1(choice($._arg, $.splat_argument))),

    left_assignment_list: $ => $._mlhs,
    _mlhs: $ => prec.left(-1, seq(
      commaSep1(choice($._lhs, $.rest_assignment, $.destructured_left_assignment)),
      optional(','),
    )),
    destructured_left_assignment: $ => prec(-1, seq('(', $._mlhs, ')')),

    rest_assignment: $ => prec(-1, seq('*', optional($._lhs))),

    _function_identifier: $ => choice(alias($.identifier_suffix, $.identifier), alias($.constant_suffix, $.constant)),
    _function_identifier_call: $ => prec.left(field('method', $._function_identifier)),
    _lhs: $ => prec.left(choice(
      $._variable,
      $.true,
      $.false,
      $.nil,
      $.scope_resolution,
      $.element_reference,
      alias($._call, $.call),
    )),

    // Left: `a ..b` and `a if b` continue the expression, they do not start a command argument
    _variable: $ => prec.left(choice(
      $.self,
      $._nonlocal_variable,
      $._operation,
    )),

    // The variables that are also method names, as in `foo x` or `super x`: `@a <<x` and `self *x` are binary
    // operations, as in Ruby
    _operation: $ => prec.right(choice(
      $.super,
      $.identifier,
      $.constant,
    )),

    operator: _ => choice(
      '..', '|', '^', '&', '<=>', '==', '===', '=~', '>', '>=', '<', '<=', '+', '!=',
      '-', '*', '/', '%', '!', '!~', '**', '<<', '>>', '~', '+@', '-@', '~@', '[]', '[]=', '`',
    ),

    _method_name: $ => choice(
      $.identifier,
      // `def self(token)`, `def super`: methods named `self` and `super`, not `def self.foo`
      alias($.self, $.identifier),
      alias($.super, $.identifier),
      $._function_identifier,
      $.constant,
      $.setter,
      $.simple_symbol,
      $.delimited_symbol,
      $.operator,
      $._nonlocal_variable,
    ),

    _nonlocal_variable: $ => choice(
      $.instance_variable,
      $.class_variable,
      $.global_variable,
    ),

    setter: $ => seq(
      field('name', choice($.identifier, alias($.self, $.identifier), alias($.super, $.identifier))),
      token.immediate('='),
    ),

    undef: $ => seq('undef', commaSep1($._method_name)),
    alias: $ => seq(
      'alias',
      field('name', $._method_name),
      field('alias', $._method_name),
    ),

    comment: _ => token(prec(PREC.COMMENT, choice(
      seq('#', /.*/),
      seq(
        /=begin.*\r?\n/,
        // Body lines: anything but a line starting with `=end` + whitespace/EOL
        repeat(choice(
          /[^=\n].*\n/,
          /\n/,
          /=([^e\n].*)?\n/,
          /=e([^n\n].*)?\n/,
          /=en([^d\n].*)?\n/,
          /=end[^\s].*\n/,
        )),
        /=end([ \t\r\f\v].*)?/,
      ),
    ))),

    integer: _ => /0[bB][01](_?[01])*|0[oO]?[0-7](_?[0-7])*|(0[dD])?\d(_?\d)*|0[xX][0-9a-fA-F](_?[0-9a-fA-F])*/,
    _int_or_float: $ => choice($.integer, $.float),
    float: _ => /\d(_?\d)*(\.\d)?(_?\d)*([eE][\+-]?\d(_?\d)*)?/,
    complex: $ => choice(
      seq($._int_or_float, token.immediate('i')),
      seq(alias($._int_or_float, $.rational), token.immediate('ri')),
    ),
    rational: $ => seq($._int_or_float, token.immediate('r')),
    super: _ => 'super',
    self: _ => 'self',
    true: _ => 'true',
    false: _ => 'false',
    nil: _ => 'nil',

    constant: _ => token(seq(/[A-Z]/, IDENTIFIER_CHARS)),
    constant_suffix: $ => choice(token(seq(/[A-Z]/, IDENTIFIER_CHARS, /[?]/)), $._constant_suffix),
    identifier: _ => token(seq(LOWER_ALPHA_CHAR, IDENTIFIER_CHARS)),
    identifier_suffix: $ => choice(token(seq(LOWER_ALPHA_CHAR, IDENTIFIER_CHARS, /[?]/)), $._identifier_suffix),
    instance_variable: _ => token(seq('@', ALPHA_CHAR, IDENTIFIER_CHARS)),
    class_variable: _ => token(seq('@@', ALPHA_CHAR, IDENTIFIER_CHARS)),

    global_variable: _ => token(choice(
      /\$(-[a-zA-Z0-9_]|[!@&`'+~=/\\,;.<>*$?:"]|[0-9]+)/,
      seq('$-', /[^\x00-\x7F]/),
      seq('$', ALPHA_CHAR, IDENTIFIER_CHARS),
    )),

    chained_string: $ => seq($.string, repeat1($.string)),

    character: _ => /\?(\\\S(\{[0-9A-Fa-f]*\}|[0-9A-Fa-f]*|-\S([MC]-\S)?)?|\S)/,

    interpolation: $ => choice(
      seq('#{', optional($._statements), '}'),
      seq($._short_interpolation, $._nonlocal_variable),
    ),

    string: $ => delimited($, $._string_start, '"'),
    subshell: $ => delimited($, $._subshell_start, '`'),
    delimited_symbol: $ => delimited($, $._symbol_start, ':"', '"'),
    regex: $ => delimited($, $._regex_start, '/'),
    string_array: $ => percentArray($, $._string_array_start, '%w(', $.bare_string),
    symbol_array: $ => percentArray($, $._symbol_array_start, '%i(', $.bare_symbol),

    heredoc_body: $ => seq(
      $._heredoc_body_start,
      repeat(choice(
        $.heredoc_content,
        $.interpolation,
        $.escape_sequence,
      )),
      $.heredoc_end,
    ),

    _literal_contents: $ => repeat1(choice(
      $.string_content,
      $.interpolation,
      $.escape_sequence,
    )),

    // https://ruby-doc.org/core-2.5.0/doc/syntax/literals_rdoc.html#label-Strings
    escape_sequence: _ => token(seq(
      '\\',
      choice(
        /[^ux0-7]/, // single character
        /x[0-9a-fA-F]{1,2}/, // hex code
        /[0-7]{1,3}/, // octal
        /u[0-9a-fA-F]{4}/, // single unicode
        /u\{[0-9a-fA-F ]+\}/, // multiple unicode
      ),
    )),

    array: $ => seq(
      '[',
      optional($._argument_list_with_trailing_comma),
      ']',
    ),

    hash: $ => seq(
      '{',
      optional(seq(
        commaSep1(choice($.pair, $.hash_splat_argument)),
        optional(','),
      )),
      '}',
    ),

    pair: $ => prec.right(choice(
      seq(
        field('key', $._arg),
        '=>',
        field('value', $._arg),
      ),
      seq(
        field('key', $.string),
        token.immediate(':'),
        field('value', $._arg),
      ),
      seq(
        field('key', choice($.hash_key_symbol, ...hashKeySymbols($))),
        token.immediate(':'),
        choice(
          field('value', optional($._arg)),
          // This alternative never matches, because '_no_line_break' tokens do not exist.
          // The purpose is give a hint to the scanner that it should not produce any line-break
          // terminators at this point.
          $._no_line_break),
      ),
    )),

    lambda: $ => seq(
      '->',
      optional($._scope_start),
      optional(
        field(
          'parameters',
          alias(
            choice(
              $.lambda_parameters_with_parens,
              $.bare_parameters,
            ),
            $.lambda_parameters,
          ),
        ),
      ),
      field('body', choice(alias($._lambda_block, $.block), alias($._lambda_do_block, $.do_block))),
    ),

    // Its `{` is a scanner token, like parse.y's tLAMBEG: after bare parameters it opens the body even
    // where a parameter default could take a block or start a hash (`-> a=b() { }`, `-> x: { }`)
    _lambda_block: $ => seq(
      alias($._lambda_brace, '{'),
      field('parameters', optional($.block_parameters)),
      optional(field('body', $.block_body)),
      '}',
      optional($._scope_end),
    ),

    _lambda_do_block: $ => seq('do', $._do_block_rest),


    lambda_parameters_with_parens: $ => seq(
      '(',
      commaSep($._formal_parameter),
      optional(seq(';', sep1(field('locals', $.identifier), ','))),
      ')',
    ),

    empty_statement: _ => prec(-1, ';'),

    _terminator: $ => choice(
      $._line_break,
      ';',
    ),
  },
});

/**
 * Creates a rule to optionally match one or more of the rules separated by `separator`
 *
 * @param {RuleOrLiteral} rule
 *
 * @param {RuleOrLiteral} separator
 *
 * @returns {ChoiceRule}
 */
function sep(rule, separator) {
  return optional(sep1(rule, separator));
}

/**
 * Creates a rule to match one or more of the rules separated by `separator`
 *
 * @param {RuleOrLiteral} rule
 *
 * @param {RuleOrLiteral} separator
 *
 * @returns {SeqRule}
 */
function sep1(rule, separator) {
  return seq(rule, repeat(seq(separator, rule)));
}

/**
 * Creates a rule to match one or more of the rules separated by a comma
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {SeqRule}
 */
function commaSep1(rule) {
  return sep1(rule, ',');
}

/**
 * Creates a rule to optionally match one or more of the rules separated by a comma
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {ChoiceRule}
 */
function commaSep(rule) {
  return optional(commaSep1(rule));
}
