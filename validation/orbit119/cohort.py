"""Generate deterministic, synthetic departmental scenarios. No patient data."""
from itertools import product
from datetime import date,timedelta
from pathlib import Path
import subprocess,json
root=Path(__file__).resolve().parent
def iso(day):return str(date(2026,1,5)+timedelta(days=day))
def weekdays(n):return [7*(i//5)+i%5 for i in range(n)]
specs={'hn_scc':(35,2,10,0,2),'nsclc':(20,2.75,10,0,2),'breast':(15,2.67,3.5,2,5),
       'prostate':(20,3,1.6,2,5),'palliative':(10,3,10,7,7)}
def scenarios():
    for site,(n,d,ab,ideal,mx) in specs.items():
        days=weekdays(n)
        for left,gap in product([0,1,2,3,4,5,7,9,10,12,15,20,25],[1,2,3,5]):
            if left+gap>=n:continue
            missed=days[n-left-gap:n-left]
            resume=missed[-1]+1
            nextday=next(i for i in range(resume,resume+4) if i%7<5)
            for sat,sun,bid in product([False,True],repeat=3):
                for policy in ['review','paired','cap6','chemo','separate','toxicity','lowOAR','short','weekdays','limit']:
                    c=dict(allow_saturday=sat,allow_sunday=sun,allow_bid=bid,bid_interval_h=6)
                    if policy not in ('review','weekdays'):
                        c.update(max_tumour_deficit_pct=1,max_late_increase_pct=3)
                    if policy=='cap6':c['max_fractions_per_week']=6
                    if policy=='chemo':c['chemo_dates']=[iso(nextday)]
                    if policy=='separate':c['allow_consecutive_bid']=False
                    if policy=='lowOAR':c['max_late_increase_pct']=.25
                    if policy=='short':c['bid_interval_h']=5.99
                    if policy=='weekdays':c.update(allow_dose_change=False,allow_extra_fractions=False)
                    oar=dict(name='Late3',alpha_beta=3,repair_half_time_h=4.4,dose_ratio=1)
                    if policy=='limit':
                        oar['max_eqd2']=n*d*(3+d)/5+.1
                        c.update(max_dose_per_fraction=d+.01,max_extra_fractions=1)
                    cfg=dict(site=site,prescription=dict(start=iso(0),n_fractions=n,dose_per_fraction=d),
                             gap=dict(missed_dates=list(map(iso,missed)),cause='toxicity' if policy=='toxicity' else 'machine'),
                             constraints=c,oars=[oar])
                    yield (site,left,gap,int(sat),int(sun),int(bid),policy),cfg
def run():
    target=root/'engine_output.jsonl'
    with target.open('w') as dest:
        subprocess.run(['node',str(root/'collect.cjs')],input=''.join(json.dumps(cfg)+'\n' for _,cfg in scenarios()),text=True,stdout=dest,check=True)
    print(sum(1 for _ in scenarios()),'runs')
if __name__=='__main__':run()
