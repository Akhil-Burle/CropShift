import mongoose from 'mongoose';

const { Schema } = mongoose;

const warehouseSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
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
          message: 'location.coordinates must be [longitude, latitude]',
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
    status: {
      type: String,
      required: true,
      enum: ['Operational', 'Danger_Zone', 'Full'],
      default: 'Operational',
    },
  },
  {
    timestamps: true,
  }
);

warehouseSchema.index({ location: '2dsphere' });

export const Warehouse = mongoose.model('Warehouse', warehouseSchema);
export default Warehouse;
