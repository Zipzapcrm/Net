from pathlib import Path
p=Path(r'C:\Users\Capito\Downloads\Fashion_CRM_V12_Complete (9)\New folder\index.html')
s=p.read_text(encoding='utf-8')
for a,b in [(940,970),(1560,1735),(2440,2520)]:
    lines=s.splitlines()
    print(f'--- {a}-{b} ---')
    print('\n'.join(f'{i+1}: {lines[i]}' for i in range(a-1,min(b,len(lines)))))
