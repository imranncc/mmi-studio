"""Build only the self-contained demo. No external input or discovery."""
from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]/'lib'
topics=['library book swap','neighborhood garden','community puzzle night','clothing exchange','toy lending fair','repair workshop','public art club','reading group','board game meetup','seed exchange']
issues=['a late request competes with an earlier booking','two helpers disagree about how to assign tasks','a visitor cannot use the sign-up form','a volunteer wants to publish the attendance list','a delivery has gone missing']
cases={}
for prefix,count,stage in [('B',3,'baseline'),('G',5,'guided'),('T',5,'transfer'),('R',3,'repair'),('E',10,'exit'),('X',5,'reserve'),('P',15,'optional')]:
 for n in range(count):
  i=len(cases)
  key=f'{prefix}{n+1:02}'
  title=topics[i%10].capitalize()
  issue=issues[i//10]
  prompt=f'You are helping run a {title.lower()}. Just before opening, {issue}. You can ask one teammate for help. Explain what you would clarify, who could be affected and how you would follow up. What would change your plan?'
  tasks=['Clarify the concern','Consider the people affected','Describe a practical follow-up']
  cases[key]=dict(id=key,title=title,source='Fictional practice set',family=f'F{n%5+1}',stage=stage,prompt=prompt,contract=dict(required_outputs=tasks,critical_outputs=tasks,material_facts_and_role=issue,serviceable_anchor='Propose a feasible first step.',strong_anchor='Explain the tradeoff and check the result.',critical_gaps=['Assuming facts without checking']))
lessons=[dict(id=f'L{i:02}',title=t,body='Practise this step in one sentence. '+b) for i,(t,b) in enumerate([
('Orientation','Use fictional situations only.'),('Read the task','Identify the decision.'),('Ask first','Name the missing fact.'),('Listen','Summarize the other perspective.'),('Consider options','Compare two feasible actions.'),('Choose','State your reasoning.'),('Follow up','Choose a way to check progress.'),('Reflect','Identify one improvement.')])]
drills=[dict(id=f'{p}{i+1:02}',title=topics[i].capitalize(),kind=k,body=f'At a {topics[i]}, {issues[i%5]}. '+('Identify the central issue.' if p=='D' else 'Explain a first step aloud.'),check='Separate the facts from assumptions.') for p,k,n in [('D','reading',10),('S','speaking',8)] for i in range(n)]
profile=dict(id='DEMO-01',title='Library swap helper',kind='roles',tags=['library','teamwork'],status='Fictional example')
doc=dict(**profile,source='Demo',body='Fictional example. A helper at a library book swap noticed that visitors could not find the returns desk. The team tested two signs and asked for feedback.')
data=dict(version='demo-1',cases=cases,lessons=lessons,drills=drills,profiles=[profile],documents={profile['id']:doc},counts={'roles':1,'contexts':0,'essays':0,'sources':0},schedule='Complete the baseline, lessons, practice and review in order.',memory='Clarify, consider, decide, follow up.',reviewer='Use only evidence in the response.',tutor='## Practice\nAsk one focused question about the next step.',retrieval='## Examples\nTreat all example records as fictional.',protocol={},exitInstructions='Complete all stations before reviewing feedback.',reserveMap={f'E{i+1:02}':f'X{i%5+1:02}' for i in range(10)})
(root/'pack-data.json').write_text(json.dumps(data,indent=2)+'\n')
