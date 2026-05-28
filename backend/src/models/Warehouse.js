import mongoose from 'mongoose';

const { Schema } = mongoose;

const warehouseSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    },
    type: {
      type: String,
      required: true,
      enum: ['Cold', 'Dry', 'FCI'],
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
        required: true,
      },
      coordinates: {
        type: [Number],
        required: true,
        validate: {
          validator(value) {
            return Array.isArray(value) && value.length === 2;
          },
          message: 'location.coordinates must contain [longitude, latitude]',
        },
      },
    },
    totalCapacityMT: {
      type: Number,
      required: true,
      min: 0,
    },
    currentStockMT: {
      type: Number,
      required: true,
      min: 0,
    },
    safeStockLimitMT: {
      type: Number,
      min: 0,
      default: 200,
    },
    status: {
      type: String,
      enum: ['Operational', 'Danger_Zone', 'Full'],
      default: 'Operational',
    },
    address: {
      type: String,
      trim: true,
    },
    code: {
      type: String,
      trim: true,
      index: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
    lastSyncedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

warehouseSchema.index({ location: '2dsphere' });

export const Warehouse = mongoose.model('Warehouse', warehouseSchema);
