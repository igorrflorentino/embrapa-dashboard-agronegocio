{#-
    absent_measures — which of a row's summed measures it does NOT carry, as one string.

    WHY a serving mart groups by it. A mart row is a SUM over Gold rows, and the BFF divides
    two such sums — value ÷ quantity — under ONE condition taken at the MART row: both sums
    present (`serving/sql._priced_pair`, the conditioned numerator of v1.108.13). That
    condition is the reading layer's pair rule only when every Gold row folded into the mart
    row agrees on which measures it has. Two Gold rows that disagree — one with a value and a
    weight, one with the weight alone — sum into ONE mart row whose two halves are both
    present and cover DIFFERENT Gold rows, and the quotient is a price over a population
    nobody chose.

    That is not hypothetical. In five of the six months from May to October 2026 a COMEX
    month landed before its IPCA (by 4.5–7 days) and its IGP-DI (by 1–8.5 days), and Gold
    leaves the month's `val_real_*` NULL until its index arrives (`gold_comex_flows`). Every
    build inside that window mixes the current year's annual rows: the corrected value of
    N-1 months over the weight of N. Prod served that state for
    ~17.6 days under IPCA and ~10.6 under IGP-DI between June and August 2026. Replaying the
    October 2026 window on prod Gold, the 2026 export price under those indices came out at
    0.51–1.00× the paired price (median 0.92) for 75 NCMs, with the priced share still at
    100%, so no note fired. Outside those windows no mart row is mixed: the immunity was by
    timing, not by construction.

    With this key in the GROUP BY, rows that differ in presence land in different mart
    rows. A summed measure is then present on a mart row exactly when it is present on each
    of its Gold rows, so the reader's row-level condition selects the same Gold rows for
    both halves — whatever the data holds, with no reader change.

    What it does NOT move: any total. The key only splits a group, and each measure's sum
    over the split rows is the sum over the original group (NULLs skipped either way), as is
    `source_rows`, and `n_cities` too — a município has one Gold row per mart key, so the
    split partitions the cities. A uniform absence (a herd's value, a pre-1994 dollar, the
    euro before 1999) splits nothing: all rows agree.

    The string lists the absent measures in the order given, ', '-separated; '' when the
    row carries them all. ARRAY_TO_STRING drops NULL elements, which is what makes the
    present ones vanish. The list MUST be exactly the measures the model sums under their own
    name; `tests/test_serving_presence_grain.py` holds every mart to that.

    Args:
      measures — the model's summed measure columns, in the order the model sums them.
-#}
{% macro absent_measures(measures) -%}
    array_to_string([
        {%- for m in measures %}
        if({{ m }} is null, '{{ m }}', null){{ ',' if not loop.last }}
        {%- endfor %}
    ], ', ')
{%- endmacro %}
