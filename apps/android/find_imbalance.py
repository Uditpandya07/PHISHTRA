import sys

with open(sys.argv[1], 'r', encoding='utf-8') as f:
    balance = 0
    for i, line in enumerate(f, 1):
        balance += line.count('{')
        balance -= line.count('}')
        if balance < 0:
            print(f"Negative balance at line {i}: {balance}")
    print(f"Final balance: {balance}")
