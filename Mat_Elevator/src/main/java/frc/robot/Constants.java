package frc.robot;

public final class Constants {
  public static final class OperatorConstants {
    public static final int kDriverControllerPort = 0;
  }

  public static final class DriveConstants {
    public static final int kLeftLeaderCanId = 1;
    public static final int kLeftFollowerCanId = 2;
    public static final int kRightLeaderCanId = 3;
    public static final int kRightFollowerCanId = 4;
    public static final int kCurrentLimitAmps = 40;
  }

  public static final class ElevatorConstants {
    public static final int kElevatorLeaderCanId = 5;
    public static final int kElevatorFollowerCanId = 6; 
    public static final int kCurrentLimitAmps = 30;

    public static final double kGearRatio = 12.0;
    public static final double kDrumRadiusM = 0.02;

    public static final double kMinHeightM = 0.0;
    public static final double kMidHeightM = 0.5;
    public static final double kMaxHeightM = 1.0;

    public static final double kMaxVelMps = 0.5; 
    public static final double kMaxAccMpss = 1.0;
    public static final double kMaxVolts = 4.0;

    public static final double kP = 0.0;
    public static final double kD = 0.0;
    public static final double kS = 0.0;
    public static final double kG = 0.0;
    public static final double kV = 0.0;

    public static final double kTiltLimitDeg = 10.0;
  }
}