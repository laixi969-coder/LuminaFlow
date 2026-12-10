export const date = (col: string) => "date(" + col + "/1000,'unixepoch')";
export const applicable = (
  table: string,
  time: string,
  provider: string,
  model: string,
) => `LEFT JOIN rates rate ON rate.rowid=(
  SELECT r.rowid FROM rates r WHERE r.provider=${provider} AND r.model=${model}
  AND r.since<=${date(table + "." + time)} ORDER BY since DESC LIMIT 1)`;

export const rated = `WITH rated AS (
    SELECT c.*,q.route,q.visitor,q.team,q.project,rate.currency,
    CASE
      WHEN rate.unit='tokens' THEN (c.input_tokens*rate.price+c.output_tokens*rate.output_price)/1000000.0
      WHEN c.state='success' THEN CASE rate.unit WHEN 'call' THEN rate.price WHEN 'image' THEN c.images*rate.price
        WHEN 'second' THEN c.seconds*rate.price END
    END AS cost FROM calls c JOIN requests q ON q.id=c.request_id
    ${applicable("c", "at", "c.provider", "c.model")} WHERE c.at>=? AND c.at<?)`;
