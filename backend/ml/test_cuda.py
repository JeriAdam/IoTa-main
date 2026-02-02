import torch

device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
print('Using device:', device)

devNumber = torch.cuda.current_device()
print('Device number:', devNumber)

devName = torch.cuda.get_device_name(devNumber) 
print('Device name:', devName)