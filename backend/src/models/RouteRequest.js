import mongoose from 'mongoose';

const { Schema } = mongoose;

const routeRequestSchema = new Schema(
  {
    truckId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    origin: {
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
          message: 'origin.coordinates must contain [longitude, latitude]',
        },
      },
    },
    destinationWarehouseId: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: true,
    },
    cargoType: {
      type: String,
      required: true,
      trim: true,
    },
    cargoWeightKg: {
      type: Number,
      required: true,
      min: 0,
    },
    priority: {
      type: String,
      enum: ['low', 'normal', 'high', 'critical'],
      default: 'normal',
    },
    routingStatus: {
      type: String,
      enum: ['queued', 'processing', 'routed', 'failed'],
      default: 'queued',
    },
    estimatedTravelTimeMin: {
      type: Number,
      required: false,
      min: 0,
    },
    etaAt: {
      type: Date,
      required: false,
    },
    notes: {
      type: String,
      trim: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      required: false,
    },
  },
  {
    timestamps: true,
  }
);

export const RouteRequest = mongoose.model('RouteRequest', routeRequestSchema);
