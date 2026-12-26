import { model, Schema } from 'mongoose';

export interface SimulatorLease {
  matchId: string;
  owner: string;
  leaseUntil: Date;
}

const leaseSchema = new Schema<SimulatorLease>(
  {
    matchId: { type: String, required: true, unique: true },
    owner: { type: String, required: true },
    leaseUntil: { type: Date, required: true },
  },
  { versionKey: false },
);

export const SimulatorLeaseModel = model<SimulatorLease>('SimulatorLease', leaseSchema);
