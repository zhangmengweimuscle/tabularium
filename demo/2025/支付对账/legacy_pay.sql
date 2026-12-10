-- 支付对账（老脚本）
select count(*) from ORD_PAY where pay_date >= :d1;
