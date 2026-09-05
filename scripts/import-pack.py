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