/* SQL word lists for local completion.  No network, no external data. */
(function () {
  'use strict';
  window.TAB_SQLWORDS = {
    common: {
      keywords: [
        'SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'JOIN', 'LEFT JOIN',
        'RIGHT JOIN', 'INNER JOIN', 'FULL JOIN', 'CROSS JOIN', 'ON', 'AS', 'AND', 'OR', 'NOT',
        'NULL', 'IS NULL', 'IS NOT NULL', 'IN', 'EXISTS', 'BETWEEN', 'LIKE', 'UNION', 'UNION ALL',
        'INTERSECT', 'EXCEPT', 'DISTINCT', 'INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE FROM',
        'CREATE TABLE', 'CREATE VIEW', 'ALTER TABLE', 'DROP TABLE', 'TRUNCATE TABLE', 'INDEX',
        'PRIMARY KEY', 'FOREIGN KEY', 'UNIQUE', 'CONSTRAINT', 'DEFAULT', 'CHECK', 'REFERENCES',
        'WITH', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'ASC', 'DESC', 'OVER', 'PARTITION BY',
        'ROWS', 'RANGE', 'PRECEDING', 'FOLLOWING', 'CURRENT ROW', 'COMMIT', 'ROLLBACK', 'BEGIN',
        'TRANSACTION', 'EXPLAIN', 'ANALYZE', 'GRANT', 'REVOKE', 'CASCADE', 'RESTRICT',
        'IF EXISTS', 'IF NOT EXISTS', 'TEMP', 'TEMPORARY', 'REPLACE', 'MERGE INTO', 'USING'
      ],
      functions: [
        'COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'COALESCE', 'CAST', 'CONVERT', 'SUBSTR', 'SUBSTRING',
        'INSTR', 'POSITION', 'LENGTH', 'CHAR_LENGTH', 'TRIM', 'LTRIM', 'RTRIM', 'UPPER', 'LOWER',
        'REPLACE', 'CONCAT', 'ROUND', 'CEIL', 'CEILING', 'FLOOR', 'ABS', 'MOD', 'POWER', 'SQRT',
        'EXTRACT', 'CURRENT_DATE', 'CURRENT_TIMESTAMP', 'ROW_NUMBER', 'RANK', 'DENSE_RANK',
        'LAG', 'LEAD', 'FIRST_VALUE', 'LAST_VALUE', 'NTILE', 'GREATEST', 'LEAST'
      ],
      types: [
        'INT', 'INTEGER', 'BIGINT', 'SMALLINT', 'TINYINT', 'DECIMAL', 'NUMERIC', 'FLOAT', 'DOUBLE',
        'CHAR', 'VARCHAR', 'TEXT', 'DATE', 'DATETIME', 'TIMESTAMP', 'BOOLEAN', 'BLOB', 'CLOB',
        'NUMBER', 'VARCHAR2'
      ]
    },
    oracle: {
      keywords: ['ROWNUM', 'ROWID', 'SYSDATE', 'SYSTIMESTAMP', 'DUAL', 'CONNECT BY', 'START WITH', 'MINUS', 'MERGE', 'FOR UPDATE', 'NOCYCLE', 'PRIOR', 'LEVEL', 'RETURNING INTO'],
      functions: ['NVL', 'NVL2', 'DECODE', 'TO_CHAR', 'TO_DATE', 'TO_NUMBER', 'TO_TIMESTAMP', 'TRUNC', 'ADD_MONTHS', 'MONTHS_BETWEEN', 'LAST_DAY', 'NEXT_DAY', 'LISTAGG', 'REGEXP_LIKE', 'REGEXP_SUBSTR', 'REGEXP_REPLACE', 'INITCAP', 'USERENV', 'SYS_CONTEXT']
    },
    mysql: {
      keywords: ['LIMIT', 'OFFSET', 'DUPLICATE KEY UPDATE', 'IGNORE', 'STRAIGHT_JOIN', 'SQL_CALC_FOUND_ROWS', 'FORCE INDEX', 'USE INDEX', 'LOCK IN SHARE MODE', 'SQL_NO_CACHE', 'SEPARATOR'],
      functions: ['IF', 'IFNULL', 'NULLIF', 'DATE_FORMAT', 'STR_TO_DATE', 'DATE_ADD', 'DATE_SUB', 'DATEDIFF', 'TIMESTAMPDIFF', 'UNIX_TIMESTAMP', 'FROM_UNIXTIME', 'CURDATE', 'CURTIME', 'NOW', 'FIND_IN_SET', 'GROUP_CONCAT', 'CONCAT_WS', 'FIELD', 'ELT', 'JSON_EXTRACT', 'JSON_UNQUOTE', 'REGEXP_REPLACE']
    },
    gbase: {
      keywords: ['LIMIT', 'OFFSET', 'DUPLICATE KEY UPDATE', 'IGNORE', 'STRAIGHT_JOIN', 'SQL_CALC_FOUND_ROWS', 'FORCE INDEX', 'USE INDEX', 'SEPARATOR'],
      functions: ['IF', 'IFNULL', 'NULLIF', 'DATE_FORMAT', 'STR_TO_DATE', 'DATE_ADD', 'DATE_SUB', 'DATEDIFF', 'TIMESTAMPDIFF', 'UNIX_TIMESTAMP', 'FROM_UNIXTIME', 'CURDATE', 'CURTIME', 'NOW', 'FIND_IN_SET', 'GROUP_CONCAT', 'CONCAT_WS', 'FIELD', 'ELT', 'JSON_EXTRACT', 'REGEXP_REPLACE']
    },
    gauss: {
      keywords: ['ILIKE', 'NOT ILIKE', 'DISTINCT ON', 'RETURNING', 'ON CONFLICT', 'LATERAL', 'TABLESAMPLE', 'ONLY', 'ARRAY', 'JSONB', 'GENERATED ALWAYS AS IDENTITY'],
      functions: ['STRING_AGG', 'ARRAY_AGG', 'GENERATE_SERIES', 'UNNEST', 'JSONB_EXTRACT_PATH_TEXT', 'TO_CHAR', 'TO_DATE', 'DATE_TRUNC', 'DATE_PART', 'NOW', 'EXTRACT', 'REGEXP_REPLACE', 'ARRAY_LENGTH']
    }
  };

  window.TAB_SQL_SNIPPETS = [
    { key: 'sel', label: 'SELECT … FROM …', text: 'SELECT \n    \nFROM \nWHERE ' },
    { key: 'sel*', label: 'SELECT * FROM …', text: 'SELECT *\nFROM \nWHERE ' },
    { key: 'ins', label: 'INSERT INTO …', text: 'INSERT INTO  (\n    \n)\nVALUES (\n    \n);' },
    { key: 'upd', label: 'UPDATE … SET …', text: 'UPDATE \nSET \nWHERE ;' },
    { key: 'del', label: 'DELETE FROM …', text: 'DELETE FROM \nWHERE ;' },
    { key: 'cte', label: 'WITH … AS (…)', text: 'WITH  AS (\n    \n)\nSELECT *\nFROM ;' },
    { key: 'join', label: 'JOIN … ON …', text: 'JOIN  ON ' },
    { key: 'lj', label: 'LEFT JOIN … ON …', text: 'LEFT JOIN  ON ' },
    { key: 'grp', label: 'GROUP BY / HAVING', text: 'GROUP BY \nHAVING ' },
    { key: 'case', label: 'CASE WHEN …', text: 'CASE \n    WHEN  THEN \n    ELSE \nEND' },
    { key: 'win', label: 'ROW_NUMBER() OVER', text: 'ROW_NUMBER() OVER (PARTITION BY  ORDER BY )' }
  ];
})();
