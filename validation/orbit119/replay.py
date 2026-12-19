"""Run from the root with python validation/orbit119/replay.py."""
import hashlib
from cohort import root, scenarios, run, subprocess, json

run()
digest=hashlib.sha256((root/'engine_output.jsonl').read_bytes()).hexdigest()
assert digest=='08c9ce48f3adca06d066096bba4a798f5399107d074b14fd8db7111f8d3b90a4', digest
print('16,000 generated outputs identical to 1.18.0')
subprocess.run(['node',str(root/'given_probes.cjs')],check=True)
cases={i:cfg for i,(_,cfg) in enumerate(scenarios())}
ref=json.loads((root/'reference.json').read_text())
inputs=[[i,cases[i],front] for i,front in ref]
subprocess.run(['node',str(root/'calendar.cjs')],input=json.dumps(inputs),text=True,check=True)
