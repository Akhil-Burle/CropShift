import mongoose from 'mongoose';

const { Schema } = mongoose;

const disasterZoneSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    hazardType: {
      type: String,
      enum: ['flood', 'fire', 'earthquake', 'storm', 'landslide', 'roadblock', 'other'],
      required: true,
    },
    severity: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    center: {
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
          message: 'center.coordinates must contain [longitude, latitude]',
        },
      },
    },
    radiusKm: {
      type: Number,
      required: true,
      min: 0,
    },
    geometry: {
      type: {
        type: String,
        enum: ['Polygon'],
        default: 'Polygon',
      },
      coordinates: {
        type: [[[Number]]],
      },
    },
    blockedRoadNodes: [
      {
        type: String,
        trim: true,
      },
    ],
    active: {
      type: Boolean,
      default: true,
    },
    source: {
      type: String,
      trim: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
    startAt: {
      type: Date,
    },
    endAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

disasterZoneSchema.index({ center: '2dsphere' });
disasterZoneSchema.index({ geometry: '2dsphere' });

export const DisasterZone = mongoose.model('DisasterZone', disasterZoneSchema);
